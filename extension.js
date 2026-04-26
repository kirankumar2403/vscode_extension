const vscode = require('vscode');
const { testAPI } = require('./tester');
const { extractRoutes } = require('./parser');
const path = require('path');

class ApiCodeLensProvider {
    provideCodeLenses(document) {
        const lenses = [];
        const text = document.getText();

        const regex = /app\.(get|post|put|delete)\(['"`](.*?)['"`]/g;

        let match;
        while ((match = regex.exec(text)) !== null) {
            const line = document.positionAt(match.index).line;

            lenses.push(new vscode.CodeLens(
                new vscode.Range(line, 0, line, 0),
                {
                    title: "🚀 Test API",
                    command: "testapi.testAPI",
                    arguments: [match[1], match[2]]
                }
            ));
        }

        return lenses;
    }
}

function tryParseRouteFromText(text) {
    if (!text) return null;
    const m = /(?:^|\b)(?:app|router)\.(get|post|put|delete)\s*\(\s*['"`]([^'"`]+)['"`]/i.exec(text);
    if (!m) return null;
    return { method: m[1].toLowerCase(), path: m[2] };
}

class SelectedRouteCodeActionProvider {
    static providedCodeActionKinds = [
        vscode.CodeActionKind.QuickFix,
        vscode.CodeActionKind.Refactor,
    ];

    provideCodeActions(document, range, _context) {
        void _context;
        const selectionText = document.getText(range);
        const lineText = document.lineAt(range.start.line).text;

        const parsed = tryParseRouteFromText(selectionText) || tryParseRouteFromText(lineText);
        if (!parsed) return;

        const action = new vscode.CodeAction('Test API: Test selected route', vscode.CodeActionKind.Refactor);
        action.command = {
            command: 'testapi.testAPIAtLine',
            title: 'Test API: Test selected route',
            arguments: [parsed.method, parsed.path, range.start.line]
        };
        return [action];
    }
}

function activate(context) {
    const output = vscode.window.createOutputChannel('Test API');
    context.subscriptions.push(output);
    const activatedAt = new Date().toISOString();
    output.appendLine(`Test API: extension activated (${activatedAt})`);
    output.show(true);
    console.log(`[testapi] activated ${activatedAt}`);
    vscode.window.showInformationMessage('Test API extension activated');

    const okDecoration = vscode.window.createTextEditorDecorationType({
        gutterIconPath: vscode.Uri.file(path.join(context.extensionPath, 'media', 'ok.svg')),
        gutterIconSize: 'contain'
    });
    const failDecoration = vscode.window.createTextEditorDecorationType({
        gutterIconPath: vscode.Uri.file(path.join(context.extensionPath, 'media', 'fail.svg')),
        gutterIconSize: 'contain'
    });
    context.subscriptions.push(okDecoration, failDecoration);

    const lastMarkByEditor = new WeakMap();
    function markLine(editor, line, ok) {
        if (!editor) return;
        const ln = Math.max(0, Math.min(line, editor.document.lineCount - 1));
        const range = editor.document.lineAt(ln).range;

        const prev = lastMarkByEditor.get(editor);
        if (prev) {
            editor.setDecorations(okDecoration, prev.ok ? [] : prev.okRanges || []);
            editor.setDecorations(failDecoration, prev.ok ? prev.failRanges || [] : []);
        }

        const okRanges = ok ? [range] : [];
        const failRanges = ok ? [] : [range];
        editor.setDecorations(okDecoration, okRanges);
        editor.setDecorations(failDecoration, failRanges);
        lastMarkByEditor.set(editor, { ok, okRanges, failRanges });
    }

    const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
    status.name = 'Test API';
    status.text = '$(rocket) Test API';
    status.tooltip = 'Test selected Express route';
    status.command = 'testapi.testSelectedRoute';
    context.subscriptions.push(status);

    const docSelector = [
        { language: 'javascript' },
        { language: 'javascriptreact' },
        { language: 'typescript' },
        { language: 'typescriptreact' },
    ];

    // Register CodeLens
    context.subscriptions.push(vscode.languages.registerCodeLensProvider(
        docSelector,
        new ApiCodeLensProvider()
    ));
    output.appendLine('Test API: CodeLens provider registered');

    // Register Code Actions (lightbulb on selection/line)
    context.subscriptions.push(vscode.languages.registerCodeActionsProvider(
        docSelector,
        new SelectedRouteCodeActionProvider(),
        { providedCodeActionKinds: SelectedRouteCodeActionProvider.providedCodeActionKinds }
    ));
    output.appendLine('Test API: CodeAction provider registered');

    function updateStatusForSelection() {
        const editor = vscode.window.activeTextEditor;
        if (!editor) {
            status.hide();
            return;
        }

        const sel = editor.selection;
        if (!sel || sel.isEmpty) {
            status.hide();
            return;
        }

        const selectedText = editor.document.getText(sel);
        const parsed = tryParseRouteFromText(selectedText) || tryParseRouteFromText(editor.document.lineAt(sel.start.line).text);
        if (!parsed) {
            status.hide();
            return;
        }

        status.text = `$(rocket) ${parsed.method.toUpperCase()} ${parsed.path}`;
        status.tooltip = 'Click to test this route';
        status.show();
    }

    context.subscriptions.push(vscode.window.onDidChangeActiveTextEditor(updateStatusForSelection));
    context.subscriptions.push(vscode.window.onDidChangeTextEditorSelection(updateStatusForSelection));
    updateStatusForSelection();
    

    // Command when clicking "Test API"
    context.subscriptions.push(
        vscode.commands.registerCommand('testapi.testAPI', async (method, path) => {
            try {
                if (!method || !path) {
                    vscode.window.showErrorMessage('Test API: missing method/path.');
                    return;
                }

                output.appendLine(`→ ${String(method).toUpperCase()} ${path}`);
                output.show(true);

                const result = await testAPI(String(method), String(path));

                output.appendLine(`← Status ${result.status}`);
                if (typeof result.data === 'string') {
                    output.appendLine(result.data);
                } else {
                    output.appendLine(JSON.stringify(result.data, null, 2));
                }

                vscode.window.showInformationMessage(`Test API: ${String(method).toUpperCase()} ${path} → ${result.status}`);
            } catch (e) {
                const msg = e instanceof Error ? e.message : String(e);
                output.appendLine(`✖ Error: ${msg}`);
                vscode.window.showErrorMessage(`Test API failed: ${msg}`);
            }
        })
    );

    // Command: test and mark a specific line (used by CodeAction)
    context.subscriptions.push(
        vscode.commands.registerCommand('testapi.testAPIAtLine', async (method, routePath, line) => {
            const editor = vscode.window.activeTextEditor;
            const result = await vscode.commands.executeCommand('testapi.testAPI', method, routePath);
            // `testapi.testAPI` doesn't return a value; re-run request to decide mark
            try {
                const r = await testAPI(String(method), String(routePath));
                const ok = Number(r.status) >= 200 && Number(r.status) < 400;
                markLine(editor, Number.isFinite(line) ? line : (editor?.selection.active.line ?? 0), ok);
            } catch {
                markLine(editor, Number.isFinite(line) ? line : (editor?.selection.active.line ?? 0), false);
            }
            return result;
        })
    );

    // Command: pick route from current file
    context.subscriptions.push(
        vscode.commands.registerCommand('testapi.pickAndTestRoute', async () => {
            const editor = vscode.window.activeTextEditor;
            if (!editor) {
                vscode.window.showErrorMessage('Test API: no active editor.');
                return;
            }

            const docPath = editor.document.uri.fsPath;
            const routes = extractRoutes(docPath).filter(r => r && r.method && r.path);
            if (!routes.length) {
                vscode.window.showInformationMessage('Test API: no routes found in current file.');
                return;
            }

            const picked = await vscode.window.showQuickPick(
                routes.map(r => ({
                    label: `${r.method.toUpperCase()} ${r.path}`,
                    route: r
                })),
                { title: 'Pick a route to test' }
            );

            if (!picked) return;
            await vscode.commands.executeCommand('testapi.testAPI', picked.route.method, picked.route.path);
        })
    );

    // Command: test route from current selection (right-click menu)
    context.subscriptions.push(
        vscode.commands.registerCommand('testapi.testSelectedRoute', async () => {
            const editor = vscode.window.activeTextEditor;
            if (!editor) {
                vscode.window.showErrorMessage('Test API: no active editor.');
                return;
            }

            const sel = editor.selection;
            if (!sel || sel.isEmpty) {
                vscode.window.showErrorMessage('Test API: select a route first.');
                return;
            }

            const selectedText = editor.document.getText(sel);
            const parsed = tryParseRouteFromText(selectedText) || tryParseRouteFromText(editor.document.lineAt(sel.start.line).text);
            if (!parsed) {
                vscode.window.showErrorMessage("Test API: selection doesn't look like app.get('/path', ...).");
                return;
            }

            const r = await testAPI(parsed.method, parsed.path);
            const ok = Number(r.status) >= 200 && Number(r.status) < 400;
            markLine(editor, sel.start.line, ok);
            output.appendLine(`← Status ${r.status}`);
            output.appendLine(typeof r.data === 'string' ? r.data : JSON.stringify(r.data, null, 2));
        })
    );
	console.log("✅ Extension Activated");
}

function deactivate() {}

module.exports = { activate, deactivate };