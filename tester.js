const axios = require('axios');
const vscode = require('vscode');

/**
 * @param {string} method
 * @param {any} path
 */
async function testAPI(method, path) {
    try {
        const normalizedMethod = String(method).toLowerCase();

        // 🔧 Read config from VS Code settings
        const cfg = vscode.workspace.getConfiguration('testapi');
        const baseUrl = cfg.get('baseUrl', 'http://localhost:5000');
        const timeout = cfg.get('requestTimeoutMs', 10000);

        // ✅ Clean URL (avoid double slashes)
        const url = `${String(baseUrl).replace(/\/$/, '')}${path}`;

        console.log("🚀 Calling:", method.toUpperCase(), url);

        // 🔥 Build request config
        const config = {
            method: normalizedMethod,
            url,
            timeout,
            headers: {
                'Content-Type': 'application/json'
            },
            ...(normalizedMethod !== 'get' ? { data: {} } : {})
        };

        // 🌐 Make API call
        const res = await axios(config);

        console.log("✅ Response:", res.status);

        return {
            status: res.status,
            data: res.data
        };

    } catch (rawError) {
        const err = /** @type {any} */ (rawError);

        if (axios.isAxiosError(err)) {
            console.error("❌ Full Error:", String(err.message));
            return {
                status: err.response?.status || 500,
                data: err.response?.data || err.message
            };
        }

        const fallbackMessage = err instanceof Error ? err.message : String(err || 'Unknown error');
        console.error("❌ Full Error:", fallbackMessage);
        return {
            status: 500,
            data: fallbackMessage
        };
    }
}

module.exports = { testAPI };