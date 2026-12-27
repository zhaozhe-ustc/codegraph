# Android 内核索引优化版 · 编译与部署

适用分支为 [perf/kernel-feature-flags](https://github.com/zhaozhe-ustc/codegraph/tree/perf/kernel-feature-flags)，基于 CodeGraph v1.6.7。修改集中在 C/C++ 条件宏的组件级查找和文件探测缓存。这里编译的是 **CodeGraph**，索引 Android 源码不需要先编译内核。

|使用场景|建议方式|
|---|---|
|Linux 开发机或服务器|[从源码安装到用户目录](#linux)，使用独立命令 `codegraph-kernel`|
|无 Node.js 或无法联网的 Linux 主机|[制作自带 Node.js 的离线包](#offline)，按目标架构打包|
|Windows 开发机|[PowerShell 构建并运行](#windows)|
|连接编辑器或 AI 客户端|[指定本分支的 MCP 入口](#mcp)|

源码构建使用 Git、Node.js 24.x 和随附的 npm，建议使用该系列最新补丁版。先用 `node -e "require('node:sqlite')"` 确认运行时包含 SQLite。默认使用随项目分发的 WASM 语法文件，可选 Rust 原生引擎。请保留源码工作目录、`dist` 和 `node_modules`。单独复制入口 JS 文件无法部署。

<a id="linux"></a>
## Linux 源码部署

在目标主机的 Bash 中执行。选择一个全新目录，安装过程无需 root 权限。下面的软链接不会覆盖已有命令。验证脚本在临时目录测试建库、C 条件宏、调用查询和增量同步，输出 `PASS` 后清理临时项目。

```bash
set -euo pipefail
node --version
npm --version
node -e "require('node:sqlite')"
CG_HOME="$HOME/.local/opt/codegraph-kernel"
mkdir -p "$HOME/.local/opt" "$HOME/.local/bin"
git clone --single-branch --branch perf/kernel-feature-flags \
  https://github.com/zhaozhe-ustc/codegraph.git "$CG_HOME"
cd "$CG_HOME"
git rev-parse HEAD
npm ci --include=dev
npm run build
node scripts/check-optimized-build.mjs
ln -s "$CG_HOME/dist/bin/codegraph.js" "$HOME/.local/bin/codegraph-kernel"
export PATH="$HOME/.local/bin:$PATH"
codegraph-kernel --version
```

需要在其他终端使用时，把上面的 `export PATH` 行加入对应 shell 配置。版本号仍为 `1.6.7`，用 `git -C "$CG_HOME" rev-parse HEAD` 确认具体提交。仓库首页的通用安装器和 `codegraph upgrade` 面向上游发行版，更新这个分支请用下文的 Git 步骤。

### 可选的 Rust 引擎

在需要加速的 Linux 主机上，准备 Rust stable（含 Cargo）、C/C++ 编译器及构建工具。Ubuntu 或 Debian 可用 `build-essential` 提供本机编译工具。在同一源码目录运行以下命令。

```bash
cd "$CG_HOME"
npm run build:kernel
node -e "if (!require('./dist/extraction/kernel/loader').kernelSupports('c')) throw Error('C kernel unavailable')"
node scripts/check-optimized-build.mjs
```

本机产物位于 `codegraph-kernel/prebuilds/<平台>-<架构>/codegraph-kernel.node`。更换分支或升级后请重新编译。要与 WASM 测试对照，可以用 `CODEGRAPH_KERNEL=0 codegraph-kernel status /path/to/android`，并在实际的 `init` 或 `index` 命令前也加该环境变量。

<a id="offline"></a>
## Linux 离线部署

构建机需要能访问 npm、Node.js 下载站，具备 Bash、curl、GNU tar、gzip 和 sha256sum。完成源码构建后，在仓库根目录运行。Linux x86_64 选择 `linux-x64`，AArch64 选择 `linux-arm64`。建议使用与目标机相同的架构与兼容的 glibc 环境。原生模块只有在对应架构的预构建文件存在时才会随包分发。也可在 Windows 完成下文的 PowerShell 构建后，在 Git Bash 中运行此段制作 Linux WASM 包。

```bash
target=linux-x64
bash scripts/build-bundle.sh "$target"
cd release
tar -tvzf "codegraph-$target.tar.gz" | grep -E '/(node|bin/codegraph)$'
sha256sum "codegraph-$target.tar.gz" > "codegraph-$target.tar.gz.sha256"
```

上面的列表中 `node` 和 `bin/codegraph` 都应带执行权限。把生成的压缩包和校验文件一起传到目标机。目标机进入文件所在目录，使用与构建时相同的 `target`。下例创建新目录，便于并行保留旧版本。

```bash
set -euo pipefail
target=linux-x64
sha256sum -c "codegraph-$target.tar.gz.sha256"
mkdir -p "$HOME/.local/opt"
release_dir="$(mktemp -d "$HOME/.local/opt/codegraph.XXXXXXXX")"
tar -xzf "codegraph-$target.tar.gz" -C "$release_dir"
CG_BIN="$release_dir/codegraph-$target/bin/codegraph"
"$CG_BIN" --version
printf '%s\n' "$CG_BIN"
```

记录打印出的绝对路径。离线环境中将下文的 `codegraph-kernel` 换成 `"$CG_BIN"`。启动器会从包内加载 Node.js 和运行依赖，目标机无需再执行 npm。首次部署后用一个小项目验证 `init`、`status` 和 `query`。

<a id="windows"></a>
## Windows PowerShell

先安装 Git 和 Node.js 24.x。以下示例使用单独的工作目录，保持已安装的全局 CLI 不变。

```powershell
$ErrorActionPreference = 'Stop'
$CgHome = Join-Path $HOME 'codegraph-kernel'
git clone --single-branch --branch perf/kernel-feature-flags https://github.com/zhaozhe-ustc/codegraph.git $CgHome
if ($LASTEXITCODE -ne 0) { throw 'Clone failed' }
Set-Location -LiteralPath $CgHome
git rev-parse HEAD
node.exe --version
node.exe -e "require('node:sqlite')"
if ($LASTEXITCODE -ne 0) { throw 'Node SQLite unavailable' }
npm.cmd ci --include=dev
if ($LASTEXITCODE -ne 0) { throw 'Install failed' }
npm.cmd run build
if ($LASTEXITCODE -ne 0) { throw 'Build failed' }
node.exe scripts/check-optimized-build.mjs
if ($LASTEXITCODE -ne 0) { throw 'Smoke test failed' }
$CgCli = Join-Path $CgHome 'dist\bin\codegraph.js'
node.exe $CgCli --version
```

在其他 PowerShell 会话中可直接执行 `node.exe "$HOME\codegraph-kernel\dist\bin\codegraph.js" --version`。

## 建索引与日常查询

将示例路径改为包含 `common/init/main.c` 的 Android 源码根目录。如果只检出了内核 common 仓库，请把查询中的文件参数改为 `init/main.c`。请在有写权限的源码目录中建索引。仅对尚无索引的目录使用 `init`。

**Linux**

```bash
project=/srv/src/android
time codegraph-kernel init -y --local-only -v "$project"
codegraph-kernel status --json "$project"
codegraph-kernel query start_kernel -p "$project" -k function -j
codegraph-kernel callees start_kernel -p "$project" -f common/init/main.c -l 10 -j
codegraph-kernel sync "$project"
```

**Windows**

```powershell
$Project = 'D:\src\android'
$Elapsed = Measure-Command {
    node.exe $CgCli init -y --local-only -v $Project | Out-Host
    if ($LASTEXITCODE -ne 0) { throw 'Indexing failed' }
}
$Elapsed.TotalSeconds
node.exe $CgCli status --json $Project
node.exe $CgCli query start_kernel -p $Project -k function -j
node.exe $CgCli callees start_kernel -p $Project -f common/init/main.c -l 10 -j
node.exe $CgCli sync $Project
```

- 验收时检查进程退出码为 0，`index.state` 为 `complete`，`index.pendingRefs` 为 0。还需检查 `filesWithParseErrors`、`filesOverSizeLimit` 和实际查询目标。队列清空不代表所有引用都已匹配。
- 日常代码变动使用 `sync`。需要重新生成全部索引时，先关闭该项目的写入进程，保留必要备份，再执行 `index <项目路径>`。对比两个版本建议分别使用相同提交的空索引副本，避免 `sync` 和旧数据库干扰计时。
- 大型项目请预留磁盘空间给 SQLite、临时文件和 WAL，长时间运行时避免系统进入待机。默认范围会跳过部分名为 `build`、`target` 的目录。若关心 NVMe target 等子系统，请用 `files` 和 `query` 单独核查覆盖范围。

<a id="mcp"></a>
## MCP 与升级

使用 stdio 的客户端可以直接调用本分支的 CLI。下面是 Linux 源码部署示例，请替换为实际绝对路径。使用 `command -v node` 或 PowerShell 的 `(Get-Command node.exe).Source` 找到正确运行时。

```json
{
  "mcpServers": {
    "codegraph-kernel": {
      "command": "/usr/bin/node",
      "args": ["/home/dev/.local/opt/codegraph-kernel/dist/bin/codegraph.js", "serve", "--mcp", "--path", "/srv/src/android"]
    }
  }
}
```

Windows 下可用 `C:/Program Files/nodejs/node.exe` 和实际的 JS、项目路径。离线包则将 `command` 设为包内 `bin/codegraph` 的绝对路径，移除 `args` 中的 JS 路径。重启客户端后核对工具指向的项目。避免对同一项目同时启动两套索引写入服务。

更新前记录当前提交并停止正在使用该目录的服务。在源码目录执行 `git pull --ff-only`、`npm ci --include=dev`、`npm run build` 和 `node scripts/check-optimized-build.mjs`。PowerShell 下使用 `npm.cmd`。使用 Rust 时也要重建原生模块。离线升级请重新打包并切换启动路径，回退时可切回保留的旧目录。
