const axios = require('axios');
const vscode = require('vscode');
const net = require('net');
const path = require('path');
require('dotenv').config({
    path: vscode.workspace.workspaceFolders?.[0]
        ? path.join(vscode.workspace.workspaceFolders[0].uri.fsPath, '.env')
        : undefined
});



/**
 * Detect running backend port

/**
 * Resolve base URL
 * Priority: ENV → CONFIG → AUTO-DETECT → DEFAULT
 */
async function resolveBaseUrl() {
    const cfg = vscode.workspace.getConfiguration('testapi');

    console.log("---- BASE URL RESOLUTION ----");

    // 🔥 1. ENV (.env file)
    const envBase = process.env.BASE_URL;
    const envPort = process.env.TESTAPI_PORT || process.env.PORT;

    console.log("ENV BASE_URL:", envBase);
    console.log("ENV PORT:", envPort);

    if (envBase) {
        console.log("✅ Using BASE_URL from .env");
        return envBase;
    }

    if (envPort) {
        console.log("✅ Using PORT from .env:", envPort);
        return `http://localhost:${envPort}`;
    }

    // 🔧 2. VS Code config
    const configUrl = cfg.get('baseUrl');
    console.log("CONFIG URL:", configUrl);

    if (configUrl && String(configUrl).trim() !== "") {
        console.log("✅ Using config URL");
        return configUrl;
    }


    // ⚠️ 4. Default fallback
    console.log("⚠️ Falling back to 5000");
    return 'http://localhost:5000';
}

/**
 * @param {string} method
 * @param {string} path
 */
async function testAPI(method, path) {
    try {
        const normalizedMethod = String(method).toLowerCase();

        const cfg = vscode.workspace.getConfiguration('testapi');
        const timeout = cfg.get('requestTimeoutMs', 10000);

        const baseUrl = await resolveBaseUrl();

        console.log("🌐 Final Base URL:", baseUrl);

        // Safe URL join
        const url = `${String(baseUrl).replace(/\/$/, '')}/${String(path).replace(/^\//, '')}`;

        console.log("🚀 Calling:", normalizedMethod.toUpperCase(), url);

        const config = {
            method: normalizedMethod,
            url,
            timeout,
            headers: {
                'Content-Type': 'application/json'
            },
            ...(normalizedMethod !== 'get' ? { data: {} } : {})
        };

        const res = await axios(config);

        console.log("✅ Response:", res.status);

        return {
            status: res.status,
            data: res.data
        };

    } catch (rawError) {
        const err = rawError;

        if (axios.isAxiosError(err)) {
            console.error("❌ Axios Error:");
            console.error("Message:", err.message);
            console.error("Code:", err.code);
            console.error("URL:", err.config?.url);

            return {
                status: err.response?.status || 500,
                data: err.response?.data || err.message
            };
        }

        const fallbackMessage =
            err instanceof Error ? err.message : String(err || 'Unknown error');

        console.error("❌ Error:", fallbackMessage);

        return {
            status: 500,
            data: fallbackMessage
        };
    }
}

module.exports = { testAPI };