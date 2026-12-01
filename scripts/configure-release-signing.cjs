const fs = require('node:fs');
const path = require('node:path');

const gradlePath = path.resolve(__dirname, '..', 'android', 'app', 'build.gradle');
if (!fs.existsSync(gradlePath)) throw new Error('Android app/build.gradle was not generated.');

let gradle = fs.readFileSync(gradlePath, 'utf8');
if (!process.env.ANDROID_KEYSTORE_PASSWORD ||
    !process.env.ANDROID_KEY_ALIAS ||
    !process.env.ANDROID_KEY_PASSWORD ||
    !process.env.ANDROID_KEYSTORE_PATH) {
  throw new Error('Missing Android release-signing environment variables.');
}

const signingConfig = \`
    signingConfigs {
        release {
            storeFile file(System.getenv('ANDROID_KEYSTORE_PATH'))
            storePassword System.getenv('ANDROID_KEYSTORE_PASSWORD')
            keyAlias System.getenv('ANDROID_KEY_ALIAS')
            keyPassword System.getenv('ANDROID_KEY_PASSWORD')
        }
    }
\`;

if (!gradle.includes('signingConfigs {')) {
  gradle = gradle.replace(/android\s*\{/, match => match + signingConfig);
}
const releaseBlock = /(buildTypes\s*\{\s*release\s*\{)/;
if (!releaseBlock.test(gradle)) throw new Error('Could not locate release build type in app/build.gradle.');
gradle = gradle.replace(releaseBlock, '$1\n            signingConfig signingConfigs.release');
fs.writeFileSync(gradlePath, gradle);
console.log('Configured signed Android release build.');
