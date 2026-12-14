"""创建 GitHub Release 并上传构建产物。

用法：
    npm run dist && python scripts/release.py [版本号]

凭证来源：Windows 凭据管理器里已存的 GitHub 凭据（`git credential fill`），
token 需带 `repo` scope。不会打印、也不会落盘。

注意：
  * 附件上传端点在 uploads.github.com，不是 api.github.com
  * GitHub 附件名不接受非 ASCII 字符，所以这里统一用英文名
"""
import json
import os
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
import uuid

REPO = "Ostkakah/hb-markdown-reader"
API = f"https://api.github.com/repos/{REPO}"
UPLOAD = f"https://uploads.github.com/repos/{REPO}"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, "dist")

# 构建产物 → Release 附件名
ASSETS = [
    ("md-reader-*-portable.exe", "md-reader-{ver}-portable.exe"),
    ("md-reader-*-setup.exe", "md-reader-{ver}-setup.exe"),
]

BODY = """## Markdown 阅读器 {ver}

本地 Markdown 阅读器 —— 目录树 · 跨文件全文搜索 · 分栏编辑 · 书签。

**所有数据留在本机**，运行期间只监听 `127.0.0.1`，不联网上传任何内容。

### 下载

| 文件 | 说明 |
|---|---|
| `md-reader-{ver}-portable.exe` | **单文件便携版**，双击即用。首次运行会把自己解压到 `%TEMP%`，用完自动清理；可随意拷贝、改名 |
| `md-reader-{ver}-setup.exe` | **安装版**，可选择安装目录，自动创建开始菜单和桌面快捷方式，带卸载程序 |

两个版本功能完全一致，均 **无需安装 Node 或任何运行时**。

### 功能

- 目录树（多目录切换、折叠、文件名过滤）
- 跨文件全文搜索（文件 + 行号 + 命中片段，点击直达并高亮）
- 分栏编辑：左边写源码，右边实时预览
- 新建文件 / 保存 / 另存为 / 只读文件识别
- 书签：标记阅读位置并显示标记时间，一键跳回、继续上次阅读
- 大纲跟随滚动（边缘小把手可收起）
- 代码高亮 + 一键复制、表格横向滚动
- 深浅色主题、打印导出 PDF、拖拽打开

### 快捷键

`Ctrl+N` 新建 · `Ctrl+E` 分栏编辑 · `Ctrl+S` 保存 · `Ctrl+Shift+B` 书签 · `Ctrl+F` 搜索 · `Ctrl+B` 文件树 · `Ctrl+G` 大纲 · `Ctrl+D` 深浅色

> 未做数字签名，Windows SmartScreen 可能提示"未知发布者"，点"更多信息 → 仍要运行"即可。
"""


def get_token():
    out = subprocess.run(
        ["git", "credential", "fill"],
        input="protocol=https\nhost=github.com\n\n",
        capture_output=True, text=True,
    ).stdout
    for line in out.splitlines():
        if line.lower().startswith("password="):
            return line.split("=", 1)[1].strip()
    raise SystemExit("没有取到 GitHub 凭据，请先在浏览器/VSCode 里用 GitHub 账号登录一次")


def api(method, url, token, data=None, headers=None):
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header("Authorization", f"Bearer {token}")
    req.add_header("Accept", "application/vnd.github+json")
    req.add_header("X-GitHub-Api-Version", "2022-11-28")
    for k, v in (headers or {}).items():
        req.add_header(k, v)
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            raw = r.read().decode("utf-8")
            return json.loads(raw) if raw.strip() else {"ok": True}
    except urllib.error.HTTPError as e:
        sys.exit(f"[!] HTTP {e.code}: {e.read().decode('utf-8')[:400]}")


def upload(rel_id, path, name, token):
    size = os.path.getsize(path)
    print(f"  → 上传 {name} ({size/1048576:.1f} MB) ...", end="", flush=True)
    boundary = uuid.uuid4().hex
    with open(path, "rb") as f:
        payload = b"".join([
            f"--{boundary}\r\n".encode(),
            f'Content-Disposition: form-data; name="asset"; filename="{name}"\r\n'.encode(),
            b"Content-Type: application/octet-stream\r\n\r\n",
            f.read(),
            f"\r\n--{boundary}--\r\n".encode(),
        ])
    url = f"{UPLOAD}/releases/{rel_id}/assets?name={urllib.parse.quote(name)}"
    req = urllib.request.Request(url, data=payload, method="POST")
    req.add_header("Authorization", f"Bearer {token}")
    req.add_header("Accept", "application/vnd.github+json")
    req.add_header("Content-Type", f"multipart/form-data; boundary={boundary}")
    req.add_header("Content-Length", str(len(payload)))
    with urllib.request.urlopen(req, timeout=1800) as r:
        j = json.loads(r.read().decode("utf-8"))
    print(f"完成 ({j.get('size', 0)/1048576:.1f} MB)")
    return j


def find(pattern):
    import glob
    hits = sorted(glob.glob(os.path.join(DIST, pattern)))
    return hits[-1] if hits else None


if __name__ == "__main__":
    ver = sys.argv[1] if len(sys.argv) > 1 else "v1.0.0"
    tag = ver if ver.startswith("v") else "v" + ver
    token = get_token()
    print("✓ 凭证就绪")

    existing = api("GET", f"{API}/releases", token)
    for r in existing:
        if r.get("tag_name") == tag:
            print(f"  删除已存在的 release {tag}")
            api("DELETE", f"{API}/releases/{r['id']}", token)

    rel = api("POST", f"{API}/releases", token,
              data=json.dumps({"tag_name": tag, "name": tag,
                               "body": BODY.replace("{ver}", tag.lstrip("v")),
                               "draft": False, "prerelease": False}).encode("utf-8"),
              headers={"Content-Type": "application/json"})
    print(f"✓ Release 已创建: {rel['html_url']}")

    for pattern, name_tpl in ASSETS:
        path = find(pattern)
        if not path:
            print(f"  跳过（未找到 {pattern}）")
            continue
        upload(rel["id"], path, name_tpl.replace("{ver}", tag.lstrip("v")), token)

    rel = api("GET", f"{API}/releases/tags/{tag}", token)
    print(f"\n最终 Release: {rel['html_url']}")
    for a in rel.get("assets", []):
        print(f"  · {a['name']}  {a['size']/1048576:.1f} MB")
        print(f"    {a['browser_download_url']}")
