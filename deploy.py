#!/usr/bin/env python3
"""一键部署《仙途·重铸版》到远程 Linux 主机（systemd 独立服务）"""

import io
import os
import tarfile
from pathlib import Path
import paramiko

HOST = os.environ.get("XIANTU_DEPLOY_HOST", "")
USER = os.environ.get("XIANTU_DEPLOY_USER", "root")
PASSWORD = os.environ.get("XIANTU_DEPLOY_PASSWORD", "")
REMOTE_ROOT = os.environ.get("XIANTU_DEPLOY_ROOT", "/var/www/xiantu-reborn")
PORT = int(os.environ.get("XIANTU_DEPLOY_PORT", "8080"))

ROOT = Path(__file__).resolve().parent
DIST_DIR = ROOT / "web" / "dist"
SERVER_PY = ROOT / "server" / "app.py"

SERVICE_UNIT = f"""[Unit]
Description=XianTu Reborn (Engine-Driven Cultivation RPG)
After=network.target

[Service]
Type=simple
WorkingDirectory={REMOTE_ROOT}
Environment=XIANTU_REBORN_HOST=0.0.0.0
Environment=XIANTU_REBORN_PORT={PORT}
Environment=XIANTU_REBORN_STATIC={REMOTE_ROOT}/dist
Environment=XIANTU_REBORN_DB=/var/lib/xiantu-reborn/saves.sqlite3
ExecStart=/usr/bin/python3 {REMOTE_ROOT}/app.py
Restart=always
RestartSec=2

[Install]
WantedBy=multi-user.target
"""


def main() -> None:
    assert HOST, "请设置环境变量 XIANTU_DEPLOY_HOST（目标服务器 IP/域名）"
    assert DIST_DIR.is_dir(), f"请先构建前端: {DIST_DIR}"
    assert SERVER_PY.is_file(), f"缺少后端文件: {SERVER_PY}"

    # 打包 dist + app.py 到内存 tar.gz
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tf:
        tf.add(str(SERVER_PY), arcname="app.py")
        for p in DIST_DIR.rglob("*"):
            if p.is_file():
                rel = p.relative_to(DIST_DIR).as_posix()
                tf.add(str(p), arcname=f"dist/{rel}")
    tar_bytes = buf.getvalue()
    print(f"Bundle packed: {len(tar_bytes)} bytes")

    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    client.connect(HOST, username=USER, password=PASSWORD, timeout=12)

    sftp = client.open_sftp()
    sftp.putfo(io.BytesIO(tar_bytes), "/tmp/xiantu-reborn.tar.gz")
    with sftp.open("/etc/systemd/system/xiantu-reborn.service", "w") as f:
        f.write(SERVICE_UNIT)
    sftp.close()

    setup_cmd = (
        f"mkdir -p {REMOTE_ROOT} /var/lib/xiantu-reborn && "
        f"rm -rf {REMOTE_ROOT}/dist && "
        f"tar -xzf /tmp/xiantu-reborn.tar.gz -C {REMOTE_ROOT} && "
        f"rm -f /tmp/xiantu-reborn.tar.gz && "
        f"chmod +x {REMOTE_ROOT}/app.py && "
        f"systemctl daemon-reload && "
        f"systemctl enable xiantu-reborn.service && "
        f"systemctl restart xiantu-reborn.service && "
        f"sleep 1 && "
        f"systemctl is-active xiantu-reborn.service && "
        f"curl -fsS http://127.0.0.1:{PORT}/healthz"
    )
    stdin, out, err = client.exec_command(setup_cmd)
    stdout = out.read().decode("utf-8", "replace")
    stderr = err.read().decode("utf-8", "replace")
    rc = out.channel.recv_exit_status()
    client.close()
    print("STDOUT:\n" + stdout)
    if stderr.strip():
        print("STDERR:\n" + stderr)
    assert rc == 0, f"Remote deploy failed with exit code {rc}"
    print(f"\nDeployed successfully to http://{HOST}:{PORT}/")


if __name__ == "__main__":
    main()
