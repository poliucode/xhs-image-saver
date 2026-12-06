#!/usr/bin/env bash
set -euo pipefail

USE_CN_MIRROR=false
if [[ "${1:-}" == "--cn" ]]; then
  USE_CN_MIRROR=true
fi

if [[ $EUID -ne 0 ]]; then
  echo "Please run as root or with sudo: sudo bash $0 $*"
  exit 1
fi

echo "==> Checking swap..."
if ! swapon --show | grep -q '/'; then
  echo "==> Creating 2G /swapfile for low-memory VPS stability..."
  fallocate -l 2G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=2048
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  if ! grep -q '/swapfile' /etc/fstab; then
    echo '/swapfile none swap sw 0 0' >> /etc/fstab
  fi
fi

if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
  echo "==> Docker and Docker Compose plugin are already installed."
else
  echo "==> Installing Docker CE and Compose plugin..."
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -y
  apt-get install -y ca-certificates curl gnupg

  install -m 0755 -d /etc/apt/keyrings
  if [[ "$USE_CN_MIRROR" == "true" ]]; then
    DOCKER_REPO_BASE="https://mirrors.aliyun.com/docker-ce/linux/ubuntu"
  else
    DOCKER_REPO_BASE="https://download.docker.com/linux/ubuntu"
  fi

  curl -fsSL "${DOCKER_REPO_BASE}/gpg" | gpg --dearmor --yes -o /etc/apt/keyrings/docker.gpg
  chmod a+r /etc/apt/keyrings/docker.gpg

  . /etc/os-release
  echo \
    "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] ${DOCKER_REPO_BASE} ${VERSION_CODENAME} stable" \
    > /etc/apt/sources.list.d/docker.list

  apt-get update -y
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi

if [[ "$USE_CN_MIRROR" == "true" ]]; then
  echo "==> Configuring Mainland China Docker registry mirrors..."
  mkdir -p /etc/docker
  cat >/etc/docker/daemon.json <<'EOF'
{
  "registry-mirrors": [
    "https://docker.m.daocloud.io",
    "https://docker.1ms.run",
    "https://hub-mirror.c.163.com"
  ],
  "log-driver": "json-file",
  "log-opts": {
    "max-size": "10m",
    "max-file": "3"
  }
}
EOF
fi

systemctl enable docker
systemctl restart docker

if [[ -n "${SUDO_USER:-}" && "${SUDO_USER}" != "root" ]]; then
  usermod -aG docker "${SUDO_USER}"
  echo "==> Added ${SUDO_USER} to docker group (re-login required for non-sudo docker)."
fi

docker --version
docker compose version
