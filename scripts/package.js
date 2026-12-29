/**
 * Script to automatically:
 * 1. Run tests (optional, based on flags)
 * 2. Bump package.json to the next date-based version (only if tests pass)
 * 3. Run release build
 * 4. Package extension into releases/ directory
 *
 * Usage:
 *   node scripts/package.js                    # No tests
 *   node scripts/package.js --smoke            # Run Playwright smoke tests only
 *   node scripts/package.js --full             # Run jest + full Playwright + full E2E
 *   node scripts/package.js --test-settings    # Run jest unit tests only
 *
 * Note: for an actual release (changelog cut, tag, GitHub Release, docs site
 * redeploy, VS Code Marketplace and Open VSX publish), use the `flow-release`
 * skill or `npm run release` (scripts/release.mjs) instead — this script is
 * only for quick local .vsix builds.
 */

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

// Parse command line arguments
const args = process.argv.slice(2);
const testMode = (args[0] || 'none').replace(/^--/, ''); // 'none', 'smoke', 'full', 'test-settings'

const packageJsonPath = path.join(__dirname, '..', 'package.json');
const originalPackageJson = fs.readFileSync(packageJsonPath, 'utf8');
const { VSCE_PACKAGE_FLAGS } = require('./lib/packaging.js');

async function run() {
    try {
        // Step 1: Run tests before bumping the version so a failure leaves the repo clean
        if (testMode !== 'none') {
            console.log(`\n--- Step 1: Running ${testMode.toUpperCase()} Tests ---`);
            
            if (testMode === 'smoke') {
                console.log('Running smoke tests...');
                execSync('npm run test:playwright:smoke', { stdio: 'inherit' });
            } else if (testMode === 'full') {
                console.log('Running all tests (jest + Playwright + E2E)...');
                execSync('npm test', { stdio: 'inherit' });
                execSync('npm run test:playwright', { stdio: 'inherit' });
                execSync('npm run test:e2e', { stdio: 'inherit' });
            } else if (testMode === 'test-settings') {
                console.log('Running settings tests...');
                execSync('npm test', { stdio: 'inherit' });
            } else {
                console.error(`❌ Unknown test mode: ${testMode}`);
                console.error('Valid modes: --smoke, --full, --test-settings');
                process.exit(1);
            }
            
            console.log('✅ All tests passed!');
        } else {
            console.log('\n--- Step 1: Skipping Tests ---');
            console.log('(Use --smoke, --full, or --test-settings to run tests)');
        }

        console.log('\n--- Step 2: Stamping the Next Date-Based Version (for this build only) ---');
        const { nextAvailableDateVersion } = await import('./lib/dateVersion.mjs');
        const { versionsInReleases, notNewerThan } = require('./lib/packaging');
        const pkgBefore = JSON.parse(originalPackageJson);
        const existingTags = execSync('git tag --list "v*"', { cwd: path.join(__dirname, '..'), encoding: 'utf8' })
            .split('\n')
            .map((t) => t.trim())
            .filter(Boolean);
        const releasesPath = path.join(__dirname, '..', 'releases');
        const localVersions = fs.existsSync(releasesPath)
            ? versionsInReleases(fs.readdirSync(releasesPath), pkgBefore.name)
            : new Set();
        const nextVersion = nextAvailableDateVersion(
            new Date(),
            notNewerThan([...existingTags.map((t) => t.slice(1)), pkgBefore.version, ...localVersions]),
        );
        pkgBefore.version = nextVersion;
        // Build runs in step 3; deleting prepublish keeps vsce packaging from rebuilding.
        delete pkgBefore.scripts?.['vscode:prepublish'];
        // Restored in `finally`: only scripts/release.mjs commits a version.
        fs.writeFileSync(packageJsonPath, `${JSON.stringify(pkgBefore, null, 2)}\n`);
        console.log(`Version: ${nextVersion} (package.json is restored after packaging)`);

        console.log('\n--- Step 3: Running Release Build ---');
        const releaseEnv = { ...process.env, FLOW_REQUIRE_OFK_CANVAS: '1' };
        const distDir = path.join(__dirname, '..', 'dist');
        if (fs.existsSync(distDir)) {
            fs.rmSync(distDir, { recursive: true, force: true });
        }
        execSync('npm run build:release:no-test', { stdio: 'inherit', env: releaseEnv });

        console.log('\n--- Step 4: Packaging VSIX to releases/ ---');
        // Ensure releases directory exists
        const releasesDir = path.join(__dirname, '..', 'releases');
        if (!fs.existsSync(releasesDir)) {
            fs.mkdirSync(releasesDir);
        } else {
            // Clean up existing VSIX files in releases
            const files = fs.readdirSync(releasesDir);
            files.forEach(file => {
                if (file.endsWith('.vsix')) {
                    fs.unlinkSync(path.join(releasesDir, file));
                }
            });
            console.log('🧹 Cleaned up old VSIX files in releases/');
        }

        // Run vsce package, auto-confirming its prompts via stdin (works on macOS, Linux and Windows)
        execSync(`npx vsce package ${VSCE_PACKAGE_FLAGS} --out releases/`, {
            input: 'y\n',
            stdio: ['pipe', 'inherit', 'inherit'],
        });

        console.log('\n✅ Successfully recompiled and packaged into releases/');
        console.log(`🚀 Packaged version: ${nextVersion}`);
    } catch (error) {
        console.error('\n❌ Error during recompile and package process:', error.message);
        process.exitCode = 1;
    } finally {
        fs.writeFileSync(packageJsonPath, originalPackageJson);
    }
}

run();
