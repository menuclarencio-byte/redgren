const mongoose = require('mongoose');
const dns = require('dns');

// Força DNS do Google para evitar erros de resolução
dns.setServers(['8.8.8.8', '8.8.4.4']);

const mongoUri = process.env.MONGODB_URI || 
    "mongodb+srv://atsmenoslegit13377_db_user:Kakafps223@cluster0.ynwttge.mongodb.net/TremStore?retryWrites=true&w=majority&appName=Cluster0";

// ─────────────────────────────────────────────
//  SCHEMAS
// ─────────────────────────────────────────────

// Usuários antigos (Discord ID → autorização) - mantido para compatibilidade
const UserSchema = new mongoose.Schema({
    discord_id: { type: String, required: true, unique: true },
    hwid: { type: String, default: null },
    validated_at: { type: Date, default: Date.now },
    expires_at: { type: Date, default: null }
});

// Sistema de Keys (FREE-XXXX-XXXX-XXXX-XXXX)
const KeySchema = new mongoose.Schema({
    key: { type: String, required: true, unique: true, index: true },
    discord_id: { type: String, required: true, index: true },
    discord_username: { type: String, required: true },
    hwid: { type: String, default: null },
    created_at: { type: Number, required: true },     // Unix timestamp
    expires_at: { type: Number, required: true },     // Unix timestamp
    activated_at: { type: Number, default: null },
    is_active: { type: Boolean, default: true }
});

// Estatísticas de usuário
const UserStatsSchema = new mongoose.Schema({
    discord_id: { type: String, required: true, unique: true },
    discord_username: { type: String, required: true },
    total_keys_generated: { type: Number, default: 0 },
    last_key_generated_at: { type: Number, default: null }
});

const LogSchema = new mongoose.Schema({
    discord_id: { type: String, required: true },
    action: { type: String, required: true },
    hwid: { type: String, default: null },
    timestamp: { type: Date, default: Date.now }
});

const User = mongoose.model('User', UserSchema);
const Key = mongoose.model('Key', KeySchema);
const UserStats = mongoose.model('UserStats', UserStatsSchema);
const Log = mongoose.model('Log', LogSchema);

// ─────────────────────────────────────────────
//  CONEXÃO
// ─────────────────────────────────────────────
async function initDb() {
    try {
        console.log('⏳ Conectando ao MongoDB Atlas...');
        console.log('📡 Usando DNS Seguro (Google) para evitar erros ENOTFOUND...');
        
        await mongoose.connect(mongoUri, {
            serverSelectionTimeoutMS: 30000,    // 30s para selecionar servidor
            socketTimeoutMS: 60000,              // 60s timeout do socket
            connectTimeoutMS: 30000,             // 30s para conectar
            family: 4,                           // Força IPv4 (Discloud não suporta IPv6 bem)
            
            // Configurações TLS para Discloud / VPS
            tls: true,                           // Forçar TLS
            tlsAllowInvalidCertificates: false,  // Validar certificados
            
            // Pool de conexões
            maxPoolSize: 10,
            minPoolSize: 1,
            
            // Retry automático
            retryWrites: true,
            retryReads: true,
            
            // Heartbeat
            heartbeatFrequencyMS: 10000
        });
        
        console.log('✅ Conectado ao MongoDB com sucesso!');
    } catch (err) {
        console.error('❌ Erro na conexão do MongoDB:', err.message);
        
        if (err.message.includes('bad auth') || err.message.includes('authentication failed')) {
            console.log('\n--- ❌ ERRO DE AUTENTICAÇÃO MONGODB ---');
            console.log('A senha ou usuário do MongoDB está INVÁLIDO.');
            console.log('1. Acesse: https://cloud.mongodb.com/');
            console.log('2. Database Access → Edit User → Edit Password');
            console.log('3. Atualize MONGODB_URI no .env');
        } else if (err.message.includes('ENOTFOUND') || err.message.includes('ETIMEDOUT')) {
            console.log('\n--- ❌ ERRO DE REDE / IP NÃO PERMITIDO ---');
            console.log('IMPORTANTE: O IP do Discloud precisa estar liberado!');
            console.log('1. Vá em: https://cloud.mongodb.com/');
            console.log('2. Network Access → Add IP Address');
            console.log('3. "ALLOW ACCESS FROM ANYWHERE" (0.0.0.0/0)');
            console.log('4. Confirme e aguarde 1-2 minutos');
        } else if (err.message.includes('SSL') || err.message.includes('TLS') || err.message.includes('tlsv1')) {
            console.log('\n--- ❌ ERRO DE SSL/TLS ---');
            console.log('O servidor MongoDB rejeitou a conexão SSL/TLS.');
            console.log('CAUSA MAIS PROVÁVEL: IP do Discloud não está liberado!');
            console.log('1. Acesse: https://cloud.mongodb.com/');
            console.log('2. Network Access → Add IP Address');
            console.log('3. "ALLOW ACCESS FROM ANYWHERE" (0.0.0.0/0)');
            console.log('4. Aguarde 2 minutos e reinicie o bot');
            console.log('\nOutras causas:');
            console.log('• Cluster pausado (Atlas pausa M0 sem uso → clique em Resume)');
            console.log('• Senha com caractere especial (use só letras/números)');
        }
    }
}

mongoose.connection.on('error', err => {
    console.error('❌ Erro na conexão do MongoDB:', err);
});

mongoose.connection.on('disconnected', () => {
    console.log('⚠️ MongoDB desconectado. Tentando reconectar...');
});

// ─────────────────────────────────────────────
//  FUNÇÕES ANTIGAS (compatibilidade)
// ─────────────────────────────────────────────
async function addUser(discordId, duration = 'lifetime') {
    let expiresAt = null;
    const now = new Date();

    if (duration === '1d') {
        expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    } else if (duration === '1m') {
        expiresAt = new Date(now.setMonth(now.getMonth() + 1));
    } else if (duration === '1a') {
        expiresAt = new Date(now.setFullYear(now.getFullYear() + 1));
    }

    return await User.findOneAndUpdate(
        { discord_id: discordId },
        { discord_id: discordId, expires_at: expiresAt, validated_at: new Date() },
        { upsert: true, new: true }
    );
}

async function getUser(discordId) {
    return await User.findOne({ discord_id: discordId });
}

async function isUserValidated(discordId) {
    const user = await User.findOne({ discord_id: discordId });
    return !!user;
}

async function updateHwid(discordId, hwid) {
    return await User.updateOne({ discord_id: discordId }, { hwid: hwid });
}

async function resetHwid(discordId) {
    return await User.updateOne({ discord_id: discordId }, { hwid: null });
}

async function deleteUser(discordId) {
    return await User.deleteOne({ discord_id: discordId });
}

async function addLog(discordId, action, hwid) {
    const newLog = new Log({ discord_id: discordId, action: action, hwid: hwid });
    return await newLog.save();
}

async function getLogs(limit = 50) {
    return await Log.find().sort({ timestamp: -1 }).limit(limit);
}

// ─────────────────────────────────────────────
//  SISTEMA DE KEYS (NOVO)
// ─────────────────────────────────────────────
const KeyDB = {
    init: initDb,

    async createKey(discordId, discordUsername, keyValue) {
        const now       = Math.floor(Date.now() / 1000);
        const expiresAt = now + (7 * 24 * 60 * 60); // 7 dias

        await Key.create({
            key: keyValue,
            discord_id: discordId,
            discord_username: discordUsername,
            created_at: now,
            expires_at: expiresAt,
            is_active: true
        });

        // Atualizar estatísticas do usuário
        await UserStats.findOneAndUpdate(
            { discord_id: discordId },
            {
                $set: {
                    discord_username: discordUsername,
                    last_key_generated_at: now
                },
                $inc: { total_keys_generated: 1 }
            },
            { upsert: true, new: true }
        );

        return { keyValue, expiresAt };
    },

    async getActiveKeyByDiscordId(discordId) {
        const now = Math.floor(Date.now() / 1000);
        return await Key.findOne({
            discord_id: discordId,
            is_active: true,
            expires_at: { $gt: now }
        }).sort({ created_at: -1 }).lean();
    },

    async getAnyActiveKeyByDiscordId(discordId) {
        return await Key.findOne({
            discord_id: discordId,
            is_active: true
        }).sort({ created_at: -1 }).lean();
    },

    // Valida key e vincula HWID no primeiro uso
    async bindHWID(keyValue, hwid) {
        const key = await Key.findOne({ key: keyValue }).lean();
        if (!key) return { success: false, reason: 'KEY_NOT_FOUND' };

        const now = Math.floor(Date.now() / 1000);
        if (key.expires_at < now) return { success: false, reason: 'KEY_EXPIRED' };
        if (!key.is_active)       return { success: false, reason: 'KEY_DISABLED' };

        if (key.hwid && key.hwid !== hwid) {
            return { success: false, reason: 'HWID_MISMATCH' };
        }

        if (!key.hwid) {
            await Key.updateOne(
                { key: keyValue },
                { hwid: hwid, activated_at: now }
            );
        }

        return {
            success: true,
            discordId: key.discord_id,
            discordUsername: key.discord_username,
            expiresAt: key.expires_at
        };
    },

    async revokeKeysByDiscordId(discordId) {
        await Key.updateMany(
            { discord_id: discordId, is_active: true },
            { is_active: false }
        );
        await UserStats.updateOne(
            { discord_id: discordId },
            { last_key_generated_at: 0 }
        );
    },

    async getKeyInfo(keyValue) {
        return await Key.findOne({ key: keyValue }).lean();
    },

    async cleanExpiredKeys() {
        const now = Math.floor(Date.now() / 1000);
        const result = await Key.updateMany(
            { expires_at: { $lt: now }, is_active: true },
            { is_active: false }
        );
        return result.modifiedCount || 0;
    },

    // ─────────────────────────────────────────
    //  FUNÇÕES NOVAS - Stats e gerenciamento
    // ─────────────────────────────────────────
    
    async getStats() {
        const now = Math.floor(Date.now() / 1000);
        const totalKeys = await Key.countDocuments();
        const activeKeys = await Key.countDocuments({ 
            is_active: true, 
            expires_at: { $gt: now } 
        });
        const expiredKeys = await Key.countDocuments({ 
            expires_at: { $lt: now } 
        });
        const usedKeys = await Key.countDocuments({ 
            hwid: { $ne: null } 
        });
        const totalUsers = await UserStats.countDocuments();
        
        return {
            totalKeys,
            activeKeys,
            expiredKeys,
            usedKeys,
            totalUsers
        };
    },

    async getAllActiveKeys(limit = 25) {
        const now = Math.floor(Date.now() / 1000);
        return await Key.find({ 
            is_active: true, 
            expires_at: { $gt: now } 
        })
        .sort({ created_at: -1 })
        .limit(limit)
        .lean();
    },

    async getAllKeys(limit = 25) {
        return await Key.find()
            .sort({ created_at: -1 })
            .limit(limit)
            .lean();
    },

    // Resetar HWID de uma key específica (admin)
    async resetKeyHwid(keyValue) {
        const result = await Key.updateOne(
            { key: keyValue },
            { hwid: null, activated_at: null }
        );
        return result.modifiedCount > 0;
    },

    // Resetar HWID de todas keys de um usuário
    async resetUserHwid(discordId) {
        const result = await Key.updateMany(
            { discord_id: discordId, is_active: true },
            { hwid: null, activated_at: null }
        );
        return result.modifiedCount;
    }
};

// ─────────────────────────────────────────────
//  EXPORTS
// ─────────────────────────────────────────────
module.exports = {
    initDb,
    // Funções antigas (compatibilidade)
    addUser,
    getUser,
    isUserValidated,
    updateHwid,
    resetHwid,
    deleteUser,
    addLog,
    getLogs,
    // KeyDB completo (novo)
    KeyDB,
    // Acesso direto
    Key,
    UserStats
};
