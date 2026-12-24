#!/usr/bin/env node
/**
 * lint-command-registration.js
 *
 * Static analysis: every command declared in package.json contributes.commands
 * must have a corresponding vscode.commands.registerCommand() call somewhere
 * in the src/ tree.
 *
 * Exits 1 and prints gaps if any declared command has no registration.
 * Commands in KNOWN_GAPS are intentionally unregistered (documented below).
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const PKG_FILE = path.join(ROOT, 'package.json');
const SRC_DIR = path.join(ROOT, 'src');

/**
 * Commands intentionally absent from registerCommand() calls.
 * Each entry must document WHY so the gap doesn't silently accumulate.
 */
const KNOWN_GAPS = {
    // None today: every declared command is registered with a literal id.
    // Add `'<command id>': '<why it is unregistered>'` only for a deliberate gap.
};

// ── Helpers ───────────────────────────────────────────────────────────────────

function getDeclaredCommands() {
    const pkg = JSON.parse(fs.readFileSync(PKG_FILE, 'utf8'));
    const commands = (pkg.contributes && pkg.contributes.commands) || [];
    // Generated from editorCommandMeta.ts and registered in a loop under a
    // computed id; src/__tests__/features/editorPaletteCommands.test.ts covers them.
    return [
        ...new Set(
            commands
                .map((c) => c.command)
                .filter((id) => !id.startsWith('flow.editor.')),
        ),
    ];
}

function collectSourceFiles(dir) {
    const results = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (entry.name === 'node_modules' || entry.name === '__tests__' || entry.name === '__mocks__') continue;
            results.push(...collectSourceFiles(fullPath));
        } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
            results.push(fullPath);
        }
    }
    return results;
}

function isRegistered(commandId, sources) {
    const escaped = commandId.replace(/\./g, '\\.');
    const literal = new RegExp(`["'\`]${escaped}["'\`]`);

    for (const src of sources) {
        if (literal.test(src)) {
            const hasRegister = /registerCommand/.test(src);
            if (hasRegister) return true;
        }
    }
    // The id may live in a constants module that registers nothing
    // (`NAME = "id"` or `{ name: "id" }`, e.g. linkHealthCommands.ts,
    // shared/skillCommands.ts). Then a `registerCommand(NAME` or
    // `registerCommand(X.name` call elsewhere counts as registration.
    const definition = new RegExp(`(\\w+)\\s*[:=]\\s*["'\`]${escaped}["'\`]`, 'g');
    const names = new Set();
    for (const src of sources) {
        for (const m of src.matchAll(definition)) names.add(m[1]);
    }
    for (const name of names) {
        const call = new RegExp(`registerCommand\\(\\s*(?:\\w+\\.)?${name}\\b`);
        if (sources.some((src) => call.test(src))) return true;
    }
    return false;
}

// ── Main ──────────────────────────────────────────────────────────────────────

function run() {
    const declared = getDeclaredCommands();

    const sourceContents = collectSourceFiles(SRC_DIR).map((f) =>
        fs.readFileSync(f, 'utf8'),
    );

    const results = declared.map((id) => ({
        id,
        registered: isRegistered(id, sourceContents),
        knownGap: Object.prototype.hasOwnProperty.call(KNOWN_GAPS, id),
    }));

    const covered = results.filter((r) => r.registered);
    const knownGaps = results.filter((r) => !r.registered && r.knownGap);
    const missing = results.filter((r) => !r.registered && !r.knownGap);

    const total = declared.length;
    console.log(`\nCommand registration audit — ${total} declared in package.json\n`);
    console.log(`  Registered: ${covered.length}`);

    if (knownGaps.length > 0) {
        console.log(`  Known gaps: ${knownGaps.length}`);
        for (const g of knownGaps) {
            console.log(`    ${g.id} — ${KNOWN_GAPS[g.id]}`);
        }
    }

    if (missing.length > 0) {
        console.error(`\n  UNREGISTERED (${missing.length}) — add vscode.commands.registerCommand():\n`);
        for (const m of missing) {
            console.error(`    ${m.id}`);
        }
        console.error(
            '\n  Fix: add vscode.commands.registerCommand("' + missing[0].id + '", handler)\n' +
            '       in extension.ts or a feature module, and push to context.subscriptions.\n' +
            '       If the gap is intentional, add it to KNOWN_GAPS in harness/checks/lint-command-registration.js\n' +
            '       with a clear explanation.\n',
        );
        process.exit(1);
    }

    console.log('\n  All declared commands have registered handlers.\n');
}

run();