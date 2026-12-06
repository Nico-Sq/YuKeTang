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
YKT_START_URL=https://www.yuketang.cn/v2/web/index
YKT_COURSE_LOG_URL=https://www.yuketang.cn/v2/web/studentLog/这里填写课程编号
```

`YKT_COURSE_LOG_URL` 填写学生网页中目标课程“学习日志”的地址（可保留网页原有的查询参数）。配置后程序启动时直接打开该页，每 15 秒刷新并检查一次；发现“正在上课”的记录便尝试进入对应课堂。同一学生账号必须已有查看该课程的权限。登录过期仍需在远程桌面重新扫码。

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

更新 `.env` 后执行 `sudo systemctl restart yuketang-feishu`。验证时先在老师端开启授课，检查日志中的“自动进入正在上课的课堂”和“已接入雨课堂课堂消息通道”；再发布一题，检查“飞书群提醒已发送”，最后关闭自己的电脑重复测试。WebSocket 断开时程序会尝试重载同一课堂页；登录失效仍需人工处理。此自动发现流程已用模拟页面验证，真实课堂还需联调。

`.env`、`.yuketang-profile` 和 `notified-problems.json` 不要提交到 Git，也不要提供给别人。服务器应只允许你访问这些文件。
