// Usa https nativo do Node — sem dependência extra
const https = require('https');

function postWebhook(webhookUrl, payload) {
    return new Promise((resolve) => {
        if (!webhookUrl) return resolve();
        
        const body = JSON.stringify(payload);
        const url  = new URL(webhookUrl);

        const options = {
            hostname: url.hostname,
            path: url.pathname + url.search,
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(body)
            }
        };

        const req = https.request(options, (res) => {
            res.resume();
            resolve();
        });

        req.on('error', (err) => {
            console.error('[Webhook] Erro:', err.message);
            resolve();
        });

        req.write(body);
        req.end();
    });
}

// ─────────────────────────────────────────────
//  Log de autenticação (HWID)
// ─────────────────────────────────────────────
async function sendHWIDLog(webhookUrl, data) {
    const { keyValue, hwid, discordId, discordUsername, timestamp, success, reason } = data;

    const color = success ? 0x00FF88 : 0xFF4444;
    const title = success ? '✅ Auth bem-sucedida' : '❌ Auth negada';

    await postWebhook(webhookUrl, {
        username: 'Auth Logger',
        embeds: [{
            title,
            color,
            fields: [
                { name: '🔑 Key',          value: `\`${keyValue}\``,                        inline: true  },
                { name: '👤 Usuário',      value: `<@${discordId}> (${discordUsername})`,   inline: true  },
                { name: '💻 HWID',         value: `\`${hwid || 'N/A'}\``,                   inline: false },
                { name: '📋 Status',       value: success ? '✅ Autenticado' : `❌ ${translateReason(reason)}`, inline: true },
                { name: '🕐 Timestamp',    value: `<t:${Math.floor((timestamp || Date.now()) / 1000)}:F>`,      inline: true }
            ],
            footer: { text: 'Auth System • HWID Logger' },
            timestamp: new Date().toISOString()
        }]
    });
}

// ─────────────────────────────────────────────
//  Log de geração de key
// ─────────────────────────────────────────────
async function sendKeyGenLog(webhookUrl, data) {
    const { discordId, discordUsername, expiresAt } = data;

    await postWebhook(webhookUrl, {
        username: 'Auth Logger',
        embeds: [{
            title: '🎫 Nova Key Gerada',
            color: 0x5865F2,
            fields: [
                { name: '👤 Usuário',  value: `<@${discordId}> (${discordUsername})`, inline: true },
                { name: '⏰ Expira em', value: `<t:${expiresAt}:R>`,                  inline: true }
            ],
            footer: { text: 'Auth System • Key Generator' },
            timestamp: new Date().toISOString()
        }]
    });
}

function translateReason(reason) {
    const map = {
        KEY_NOT_FOUND:          'Key não encontrada',
        KEY_EXPIRED:            'Key expirada',
        KEY_DISABLED:           'Key desativada',
        HWID_MISMATCH:          'HWID diferente do registrado',
        KEY_REVOKED_BY_ADMIN:   'Revogada por admin'
    };
    return map[reason] || reason;
}

module.exports = { sendHWIDLog, sendKeyGenLog };
