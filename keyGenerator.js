const crypto = require('crypto');

/**
 * Gera uma key no formato: FREE-XXXX-XXXX-XXXX-XXXX
 * com hash baseado no Discord ID
 */
function generateKey(discordId, secret) {
    const timestamp = Date.now().toString(36).toUpperCase();
    const random = crypto.randomBytes(6).toString('hex').toUpperCase();
    const hash = crypto
        .createHmac('sha256', secret || 'default_secret_change_me')
        .update(discordId + timestamp + random)
        .digest('hex')
        .substring(0, 8)
        .toUpperCase();

    const part1 = random.substring(0, 4);
    const part2 = random.substring(4, 8);
    const part3 = hash.substring(0, 4);
    const part4 = hash.substring(4, 8);

    return `FREE-${part1}-${part2}-${part3}-${part4}`;
}

module.exports = { generateKey };
