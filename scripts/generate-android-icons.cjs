const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');

const root = path.resolve(__dirname, '..');
const source = path.join(root, 'android-web', 'vms-icon.svg');
const res = path.join(root, 'android', 'app', 'src', 'main', 'res');
const densities = {
  'mipmap-mdpi': 48,
  'mipmap-hdpi': 72,
  'mipmap-xhdpi': 96,
  'mipmap-xxhdpi': 144,
  'mipmap-xxxhdpi': 192
};

async function main() {
  if (!fs.existsSync(source) || !fs.existsSync(res)) {
    throw new Error('VMS icon or generated Android resources were not found.');
  }
  for (const [folder, size] of Object.entries(densities)) {
    const dir = path.join(res, folder);
    fs.mkdirSync(dir, { recursive: true });
    const png = await sharp(source).resize(size, size).png().toBuffer();
    await fs.promises.writeFile(path.join(dir, 'ic_launcher.png'), png);
    await fs.promises.writeFile(path.join(dir, 'ic_launcher_round.png'), png);
    const foreground = await sharp(source).resize(Math.round(size * 0.72), Math.round(size * 0.72))
      .extend({ top: Math.round(size * 0.14), bottom: Math.round(size * 0.14), left: Math.round(size * 0.14), right: Math.round(size * 0.14), background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png().toBuffer();
    await fs.promises.writeFile(path.join(dir, 'ic_launcher_foreground.png'), foreground);
  }

  const adaptiveDir = path.join(res, 'mipmap-anydpi-v26');
  fs.mkdirSync(adaptiveDir, { recursive: true });
  const adaptive = `<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
  </adaptive-icon>`;
  await fs.promises.writeFile(path.join(adaptiveDir, 'ic_launcher.xml'), adaptive);
  await fs.promises.writeFile(path.join(adaptiveDir, 'ic_launcher_round.xml'), adaptive);

  const valuesDir = path.join(res, 'values');
  fs.mkdirSync(valuesDir, { recursive: true });
  const colors = `<resources><color name="ic_launcher_background">#650D25</color></resources>`;
  await fs.promises.writeFile(path.join(valuesDir, 'ic_launcher_background.xml'), colors);
  console.log('Generated VMS Android launcher icons.');
}

main().catch(error => { console.error(error); process.exit(1); });
