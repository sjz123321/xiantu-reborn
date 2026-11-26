#!/usr/bin/env python3
"""
仙途·重铸版 (XianTu Reborn) 轻量级服务端
- 零第三方依赖（仅 Python 3.9+ 标准库）
- 托管前端 dist/ 静态文件
- SQLite 存档与配置持久化（支持多存档与回合快照）
- 服务端 SSE 流式代理转发本地 Ollama 及云端 OpenAI/DeepSeek/Gemini/Claude API（零跨域问题）
"""

import json
import mimetypes
import os
import posixpath
import sqlite3
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

HOST = os.environ.get("XIANTU_REBORN_HOST", "0.0.0.0")
PORT = int(os.environ.get("XIANTU_REBORN_PORT", "8080"))
BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = Path(os.environ.get("XIANTU_REBORN_STATIC", str(BASE_DIR.parent / "web" / "dist"))).resolve()
DB_PATH = Path(os.environ.get("XIANTU_REBORN_DB", "/var/lib/xiantu-reborn/saves.sqlite3"))

DEFAULT_OLLAMA_URL = os.environ.get("XIANTU_DEFAULT_OLLAMA_URL", "http://127.0.0.1:11434")

DEFAULT_LLM_CONFIG: Dict[str, Any] = {
    "provider": "ollama",
    "baseUrl": DEFAULT_OLLAMA_URL,
    "apiKey": "ollama",
    "model": "qwen3-8b-roleplay-cn:v7",
    "temperature": 0.72,
    "maxTokens": 900,
    "presencePenalty": 0.45,
    "frequencyPenalty": 0.15,
    "enablePenalties": False,
    "stream": True,
    "offlineMode": False,
    "narrativeStyle": "classic",
}

DB_LOCK = threading.Lock()


def init_db() -> None:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with DB_LOCK:
        conn = sqlite3.connect(str(DB_PATH))
        try:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS saves (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    realm TEXT NOT NULL,
                    location TEXT NOT NULL,
                    turn_count INTEGER NOT NULL DEFAULT 0,
                    updated_at INTEGER NOT NULL,
                    data TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL,
                    updated_at INTEGER NOT NULL
                );
                """
            )
            conn.commit()
        finally:
            conn.close()


def get_db() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    return conn


def is_local_small_model(base_url: str, model: str, provider: str) -> bool:
    u = (base_url or "").lower()
    m = (model or "").lower()
    if provider == "ollama":
        return True
    if ":11434" in u or "ollama" in u or "127.0.0.1" in u or "localhost" in u or "192.168." in u:
        return True
    for tag in ("1.5b", "3b", "4b", "7b", "8b", "9b", "12b", "14b"):
        if tag in m:
            return True
    return False


def build_openai_url(base_url: str, path_suffix: str) -> str:
    clean = (base_url or "").strip().rstrip("/")
    if not clean:
        return ""
    if clean.endswith("/chat/completions") and path_suffix == "/chat/completions":
        return clean
    if clean.endswith("/v1"):
        return clean + path_suffix
    if clean.endswith("/v1/chat/completions"):
        return clean if path_suffix == "/chat/completions" else clean.rsplit("/chat/completions", 1)[0] + path_suffix
    return clean + "/v1" + path_suffix


def build_upstream_request(payload: Dict[str, Any], stream: bool) -> Tuple[str, Dict[str, str], bytes, str]:
    cfg = payload.get("config") or {}
    provider = str(cfg.get("provider") or "ollama").lower()
    base_url = str(cfg.get("baseUrl") or "").strip()
    api_key = str(cfg.get("apiKey") or "").strip()
    model = str(cfg.get("model") or "").strip()
    messages = payload.get("messages") or []
    temperature = float(cfg.get("temperature", 0.72))
    max_tokens = int(payload.get("maxTokens") or cfg.get("maxTokens") or 900)
    enable_penalties = bool(cfg.get("enablePenalties", False))
    presence_penalty = float(cfg.get("presencePenalty", 0.45))
    frequency_penalty = float(cfg.get("frequencyPenalty", 0.15))

    local_small = is_local_small_model(base_url, model, provider)

    if provider == "claude":
        url = (base_url.rstrip("/") if base_url else "https://api.anthropic.com") + "/v1/messages"
        sys_parts: List[str] = []
        chat_msgs: List[Dict[str, str]] = []
        for m in messages:
            role = m.get("role", "user")
            content = str(m.get("content", ""))
            if role == "system":
                sys_parts.append(content)
            else:
                chat_msgs.append({"role": role if role in ("user", "assistant") else "user", "content": content})
        if not chat_msgs or chat_msgs[0]["role"] != "user":
            chat_msgs.insert(0, {"role": "user", "content": "请开始。"})
        body: Dict[str, Any] = {
            "model": model,
            "max_tokens": max_tokens,
            "messages": chat_msgs,
            "temperature": temperature,
            "stream": stream,
        }
        if sys_parts:
            body["system"] = "\n\n".join(sys_parts)
        headers = {
            "Content-Type": "application/json",
            "x-api-key": api_key,
            "anthropic-version": "2023-06-01",
            "Accept": "text/event-stream" if stream else "application/json",
        }
        return url, headers, json.dumps(body, ensure_ascii=False).encode("utf-8"), "claude"

    if provider == "gemini":
        root = (base_url.rstrip("/") if base_url else "https://generativelanguage.googleapis.com")
        action = "streamGenerateContent?alt=sse" if stream else "generateContent"
        sep = "&" if "?" in action else "?"
        url = f"{root}/v1beta/models/{urllib.parse.quote(model, safe='')}:{action}{sep}key={urllib.parse.quote(api_key, safe='')}"
        sys_parts = []
        contents = []
        for m in messages:
            role = m.get("role", "user")
            content = str(m.get("content", ""))
            if role == "system":
                sys_parts.append(content)
            else:
                contents.append({"role": "model" if role == "assistant" else "user", "parts": [{"text": content}]})
        body = {
            "contents": contents or [{"role": "user", "parts": [{"text": "请开始。"}]}],
            "generationConfig": {
                "temperature": temperature,
                "maxOutputTokens": max_tokens,
            },
        }
        if sys_parts:
            body["systemInstruction"] = {"parts": [{"text": "\n\n".join(sys_parts)}]}
        headers = {"Content-Type": "application/json"}
        return url, headers, json.dumps(body, ensure_ascii=False).encode("utf-8"), "gemini"

    # OpenAI-compatible: ollama / deepseek / openai / custom
    if not base_url:
        if provider == "deepseek":
            base_url = "https://api.deepseek.com"
        elif provider == "openai":
            base_url = "https://api.openai.com"
        else:
            base_url = DEFAULT_OLLAMA_URL
    url = build_openai_url(base_url, "/chat/completions")
    body = {
        "model": model,
        "messages": messages,
        "temperature": min(temperature, 0.85) if local_small else temperature,
        "max_tokens": min(max_tokens, 1400) if local_small else max_tokens,
        "stream": stream,
    }
    if local_small:
        body["reasoning_effort"] = "none"
    elif enable_penalties and "reasoner" not in model.lower() and not model.lower().startswith(("o1", "o3", "o4")):
        body["presence_penalty"] = presence_penalty
        body["frequency_penalty"] = frequency_penalty

    headers = {
        "Content-Type": "application/json",
        "Accept": "text/event-stream" if stream else "application/json",
    }
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    return url, headers, json.dumps(body, ensure_ascii=False).encode("utf-8"), "openai"


def extract_delta(proto: str, data_str: str) -> str:
    try:
        obj = json.loads(data_str)
    except Exception:
        return ""
    if proto == "claude":
        if obj.get("type") == "content_block_delta":
            delta = obj.get("delta") or {}
            if delta.get("type") == "text_delta":
                return str(delta.get("text") or "")
        return ""
    if proto == "gemini":
        cands = obj.get("candidates") or []
        if cands:
            parts = (cands[0].get("content") or {}).get("parts") or []
            return "".join(str(p.get("text") or "") for p in parts if not p.get("thought"))
        return ""
    choices = obj.get("choices") or []
    if choices:
        delta = choices[0].get("delta") or {}
        content = delta.get("content")
        if content:
            return str(content)
    return ""


def extract_full_text(proto: str, raw_bytes: bytes) -> str:
    obj = json.loads(raw_bytes.decode("utf-8", errors="replace"))
    if proto == "claude":
        blocks = obj.get("content") or []
        return "".join(str(b.get("text") or "") for b in blocks if b.get("type") == "text")
    if proto == "gemini":
        cands = obj.get("candidates") or []
        if cands:
            parts = (cands[0].get("content") or {}).get("parts") or []
            return "".join(str(p.get("text") or "") for p in parts if not p.get("thought"))
        return ""
    choices = obj.get("choices") or []
    if choices:
        return str((choices[0].get("message") or {}).get("content") or "")
    return ""


class XianTuHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args: Any) -> None:
        sys.stdout.write(f"[{time.strftime('%H:%M:%S')}] {self.address_string()} - {fmt % args}\n")
        sys.stdout.flush()

    def _send_json(self, status: int, data: Any) -> None:
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self) -> Dict[str, Any]:
        length = int(self.headers.get("Content-Length") or "0")
        raw = self.rfile.read(length) if length > 0 else b"{}"
        return json.loads(raw.decode("utf-8"))

    def do_GET(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path == "/healthz":
            self._send_json(200, {"ok": True, "service": "xiantu-reborn", "time": int(time.time())})
            return

        if path == "/api/config":
            with DB_LOCK:
                conn = get_db()
                try:
                    row = conn.execute("SELECT value FROM settings WHERE key='llm_config'").fetchone()
                    cfg = json.loads(row["value"]) if row else dict(DEFAULT_LLM_CONFIG)
                    merged = dict(DEFAULT_LLM_CONFIG)
                    merged.update(cfg)
                    self._send_json(200, merged)
                finally:
                    conn.close()
            return

        if path == "/api/saves":
            with DB_LOCK:
                conn = get_db()
                try:
                    rows = conn.execute(
                        "SELECT id, name, realm, location, turn_count, updated_at FROM saves ORDER BY updated_at DESC"
                    ).fetchall()
                    self._send_json(200, {"saves": [dict(r) for r in rows]})
                finally:
                    conn.close()
            return

        if path.startswith("/api/saves/"):
            save_id = urllib.parse.unquote(path[len("/api/saves/"):])
            with DB_LOCK:
                conn = get_db()
                try:
                    row = conn.execute("SELECT data FROM saves WHERE id=?", (save_id,)).fetchone()
                    if not row:
                        self._send_json(404, {"error": "存档不存在"})
                        return
                    self._send_json(200, json.loads(row["data"]))
                finally:
                    conn.close()
            return

        self._serve_static(path)

    def do_POST(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path == "/api/config":
            try:
                cfg = self._read_json()
                with DB_LOCK:
                    conn = get_db()
                    try:
                        conn.execute(
                            "INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, ?)",
                            ("llm_config", json.dumps(cfg, ensure_ascii=False), int(time.time())),
                        )
                        conn.commit()
                    finally:
                        conn.close()
                self._send_json(200, {"ok": True})
            except Exception as exc:
                self._send_json(400, {"error": str(exc)})
            return

        if path == "/api/saves":
            try:
                save_data = self._read_json()
                save_id = str(save_data.get("id") or "")
                if not save_id:
                    self._send_json(400, {"error": "缺少存档 id"})
                    return
                char = save_data.get("character") or {}
                realm_obj = char.get("realm") or {}
                realm_label = f"{realm_obj.get('name', '凡人')}{realm_obj.get('stage', '')}"
                loc_label = str(save_data.get("locationName") or "青冥山脚")
                turn_count = int(save_data.get("turn") or 0)
                now_ts = int(time.time())
                save_data["updatedAt"] = now_ts
                with DB_LOCK:
                    conn = get_db()
                    try:
                        conn.execute(
                            """
                            INSERT OR REPLACE INTO saves (id, name, realm, location, turn_count, updated_at, data)
                            VALUES (?, ?, ?, ?, ?, ?, ?)
                            """,
                            (
                                save_id,
                                str(char.get("name") or "无名道友"),
                                realm_label,
                                loc_label,
                                turn_count,
                                now_ts,
                                json.dumps(save_data, ensure_ascii=False),
                            ),
                        )
                        conn.commit()
                    finally:
                        conn.close()
                self._send_json(200, {"ok": True, "updatedAt": now_ts})
            except Exception as exc:
                self._send_json(400, {"error": str(exc)})
            return

        if path == "/api/llm/test":
            self._handle_llm_test()
            return

        if path == "/api/llm/complete":
            self._handle_llm_complete()
            return

        if path == "/api/llm/stream":
            self._handle_llm_stream()
            return

        self._send_json(404, {"error": "Not found"})

    def do_DELETE(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        if path.startswith("/api/saves/"):
            save_id = urllib.parse.unquote(path[len("/api/saves/"):])
            with DB_LOCK:
                conn = get_db()
                try:
                    conn.execute("DELETE FROM saves WHERE id=?", (save_id,))
                    conn.commit()
                finally:
                    conn.close()
            self._send_json(200, {"ok": True})
            return
        self._send_json(404, {"error": "Not found"})

    def _handle_llm_test(self) -> None:
        try:
            payload = self._read_json()
            test_payload = {
                "config": payload.get("config") or payload,
                "messages": [
                    {"role": "system", "content": "请简短回复“道友安好”四个字。"},
                    {"role": "user", "content": "测试连接"},
                ],
                "maxTokens": 32,
            }
            url, headers, body, proto = build_upstream_request(test_payload, stream=False)
            t0 = time.time()
            req = urllib.request.Request(url, data=body, headers=headers, method="POST")
            with urllib.request.urlopen(req, timeout=8) as resp:
                raw = resp.read()
            text = extract_full_text(proto, raw).strip()
            self._send_json(200, {"ok": True, "latencyMs": int((time.time() - t0) * 1000), "reply": text[:80]})
        except urllib.error.HTTPError as he:
            detail = he.read().decode("utf-8", errors="replace")[:300]
            self._send_json(502, {"ok": False, "error": f"HTTP {he.code}: {detail}"})
        except Exception as exc:
            self._send_json(502, {"ok": False, "error": str(exc)})

    def _handle_llm_complete(self) -> None:
        try:
            payload = self._read_json()
            url, headers, body, proto = build_upstream_request(payload, stream=False)
            req = urllib.request.Request(url, data=body, headers=headers, method="POST")
            with urllib.request.urlopen(req, timeout=45) as resp:
                raw = resp.read()
            text = extract_full_text(proto, raw)
            self._send_json(200, {"text": text})
        except urllib.error.HTTPError as he:
            detail = he.read().decode("utf-8", errors="replace")[:400]
            self._send_json(502, {"error": f"上游 API 错误 {he.code}: {detail}"})
        except Exception as exc:
            self._send_json(502, {"error": str(exc)})

    def _handle_llm_stream(self) -> None:
        try:
            payload = self._read_json()
            url, headers, body, proto = build_upstream_request(payload, stream=True)
        except Exception as exc:
            self._send_json(400, {"error": str(exc)})
            return

        req = urllib.request.Request(url, data=body, headers=headers, method="POST")
        try:
            upstream = urllib.request.urlopen(req, timeout=15)
        except urllib.error.HTTPError as he:
            detail = he.read().decode("utf-8", errors="replace")[:400]
            self._send_json(502, {"error": f"上游 API 错误 {he.code}: {detail}"})
            return
        except Exception as exc:
            self._send_json(502, {"error": f"无法连接模型服务: {exc}"})
            return

        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Connection", "close")
        self.end_headers()

        def emit_sse(obj: Dict[str, Any]) -> bool:
            try:
                line = f"data: {json.dumps(obj, ensure_ascii=False)}\n\n".encode("utf-8")
                self.wfile.write(line)
                self.wfile.flush()
                return True
            except (BrokenPipeError, ConnectionResetError, OSError):
                return False

        try:
            with upstream:
                while True:
                    raw_line = upstream.readline()
                    if not raw_line:
                        break
                    line = raw_line.decode("utf-8", errors="replace").strip()
                    if not line or line.startswith(":"):
                        continue
                    if not line.startswith("data:"):
                        continue
                    data_part = line[5:].strip()
                    if data_part == "[DONE]":
                        break
                    chunk = extract_delta(proto, data_part)
                    if chunk:
                        if not emit_sse({"delta": chunk}):
                            return
            emit_sse({"done": True})
        except Exception as exc:
            emit_sse({"error": str(exc)})

    def _serve_static(self, req_path: str) -> None:
        clean = posixpath.normpath(urllib.parse.unquote(req_path)).lstrip("/")
        if clean in ("", "."):
            clean = "index.html"
        target = (STATIC_DIR / clean).resolve()
        if not str(target).startswith(str(STATIC_DIR)) or not target.is_file():
            target = STATIC_DIR / "index.html"
        if not target.is_file():
            self._send_json(404, {"error": "前端构建产物不存在，请先构建 web/dist"})
            return
        data = target.read_bytes()
        ctype, _ = mimetypes.guess_type(str(target))
        if not ctype:
            ctype = "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/javascript", "application/json"):
            ctype += "; charset=utf-8"
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        cache = "no-cache" if target.name == "index.html" else "public, max-age=31536000, immutable"
        self.send_header("Cache-Control", cache)
        self.end_headers()
        self.wfile.write(data)


def main() -> None:
    init_db()
    server = ThreadingHTTPServer((HOST, PORT), XianTuHandler)
    print(f"XianTu Reborn server listening on http://{HOST}:{PORT} (static={STATIC_DIR}, db={DB_PATH})", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
