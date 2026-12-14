/**
 * electron-builder afterPack 钩子
 *
 * 为什么需要它：electron-builder 默认会下载 winCodeSign 来给 exe 改图标/版本信息，
 * 而 GitHub Releases 在部分网络下连不上，会导致打包卡死或失败。
 * 其实 electron-winstaller 已经自带了 rcedit.exe（就在 node_modules 里），用它本地改就够了。
 *
 * 所以打包配置里设了 win.signAndEditExecutable = false（跳过下载），
 * 由这个钩子在打包完成后补上图标和版本信息。
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;

  const appDir = context.appOutDir;
  const exeName = context.packager.appInfo.productFilename + '.exe';
  const exePath = path.join(appDir, exeName);
  const iconPath = path.join(context.packager.projectDir, 'build', 'icon.ico');
  const rcedit = path.join(
    context.packager.projectDir,
    'node_modules', 'electron-winstaller', 'vendor', 'rcedit.exe'
  );

  if (!fs.existsSync(exePath)) {
    console.warn('  [afterPack] 找不到 ' + exePath + '，跳过图标设置');
    return;
  }
  if (!fs.existsSync(rcedit)) {
    console.warn('  [afterPack] 找不到 rcedit.exe，跳过图标设置');
    return;
  }

  const args = [exePath];
  if (fs.existsSync(iconPath)) {
    args.push('--set-icon', iconPath);
  }
  args.push(
    '--set-version-string', 'ProductName', context.packager.appInfo.productName,
    '--set-version-string', 'FileDescription', context.packager.appInfo.productName,
    '--set-version-string', 'CompanyName', context.packager.appInfo.productName,
    '--set-file-version', context.packager.appInfo.version,
    '--set-product-version', context.packager.appInfo.version
  );

  try {
    execFileSync(rcedit, args, { stdio: 'ignore' });
    console.log('  [afterPack] 已用本地 rcedit 设置图标与版本信息');
  } catch (e) {
    console.warn('  [afterPack] 设置图标失败（不影响打包结果）：' + e.message);
  }
};
