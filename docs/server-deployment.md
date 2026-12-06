# Ubuntu 服务器常驻部署

这份步骤适用于有图形远程桌面的 Ubuntu 服务器。首次扫码登录需要能看到服务器上的浏览器；完成登录后可以切换为无界面运行。服务器和本机电脑各有独立的浏览器登录状态。

## 1. 安装与首次登录

以准备长期运行服务的普通用户登录服务器，安装 Node.js 20.12+、Git，然后执行：

```bash
git clone https://github.com/Nico-Sq/YuKeTang.git ~/YuKeTang
cd ~/YuKeTang
npm ci
npx playwright install --with-deps chromium
cp .env.example .env
chmod 600 .env
```

编辑 `.env`，填写飞书 Webhook 和签名密钥。保持 `YKT_HEADLESS=false`，在服务器远程桌面的终端执行 `npm start`；用手机扫描**服务器浏览器**的登录二维码，并进入一堂正在进行的课堂。看到“已接入雨课堂课堂消息通道”才说明已连上该课堂。按 `Ctrl+C` 停止程序，保留 `.yuketang-profile`。

如果服务器没有图形远程桌面，当前版本不能在纯 SSH 终端完成首次扫码登录，需要先提供远程桌面或另行实现登录引导。

## 2. 配置课堂入口与无界面模式

在 `.env` 中设：

```dotenv
YKT_HEADLESS=true
YKT_START_URL=https://www.yuketang.cn/lesson/fullscreen/v3/这里填写学生课堂链接
```

`YKT_START_URL` 要使用学生能进入的课堂地址。若该地址只对应这一堂课，下次老师创建新课堂时须更新它并重启服务；程序不会自动发现或扫描新的课堂二维码。登录过期也需在远程桌面重新扫码。

先手动执行一次 `npm start`，确认日志显示“已接入雨课堂课堂消息通道”，然后用 `Ctrl+C` 停止。不要同时运行两个使用同一 `.yuketang-profile` 的程序。

## 3. 设置 systemd 开机自启

先执行 `whoami`、`pwd`、`command -v node`，将结果分别填入下方的 `User`、`WorkingDirectory` 和 `ExecStart`。创建 `/etc/systemd/system/yuketang-feishu.service`：

```ini
[Unit]
Description=YuKeTang Feishu notifier
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=替换为运行用户
WorkingDirectory=/home/替换为运行用户/YuKeTang
ExecStart=/usr/bin/node src/index.js
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
```

启用并查看日志：

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now yuketang-feishu
sudo systemctl status yuketang-feishu
journalctl -u yuketang-feishu -f
```

更新 `.env` 中的课堂链接后执行 `sudo systemctl restart yuketang-feishu`。验证时在老师端发布一题，检查日志中的“发现新题”和“飞书群提醒已发送”，再关闭自己的电脑重复测试。WebSocket 断开时程序会尝试重载同一课堂页；登录失效、课堂结束或课堂链接改变仍需人工处理。

`.env`、`.yuketang-profile` 和 `notified-problems.json` 不要提交到 Git，也不要提供给别人。服务器应只允许你访问这些文件。
