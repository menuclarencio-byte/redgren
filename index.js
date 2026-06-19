require('dotenv').config();

// ═══════════════════════════════════════════════════════════════
//  BOT DISCORD + API HTTP - Optimouser IA
//  Hospedado no Render.com
//  
//  Tudo num lugar só:
//  - Bot Discord (slash commands, botões, modais)
//  - API HTTP (POST /auth para o programa C++)
// ═══════════════════════════════════════════════════════════════

// FORÇAR IPv4 - alguns providers têm problemas com IPv6
const dns = require('dns');
dns.setDefaultResultOrder('ipv4first');
dns.setServers(['8.8.8.8', '8.8.4.4', '1.1.1.1']);

process.on('uncaughtException', (err) => {
    console.error('❌ [UNCAUGHT EXCEPTION]:', err.message);
    console.error(err.stack);
});
process.on('unhandledRejection', (reason) => {
    console.error('❌ [UNHANDLED REJECTION]:', reason);
});

const {
    Client,
    GatewayIntentBits,
    PermissionFlagsBits,
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    Events,
    REST,
    Routes
} = require('discord.js');

const {
    initDb,
    addUser,
    resetHwid,
    deleteUser,
    getLogs,
    getUser,
    KeyDB
} = require('./database');

const { generateKey } = require('./keyGenerator');
const { sendHWIDLog, sendKeyGenLog } = require('./webhook');
const {
    sendFeedbackPanel,
    handleFeedbackButton,
    handleFeedbackSubmit,
    handleTicketButton,
    handleCloseTicket
} = require('./feedback');

const express = require('express');
const cors = require('cors');

console.log('🚀 Iniciando AuthBot + API...');

// ═══════════════════════════════════════════════════════════════
//  CLIENTE DISCORD
//  
//  IMPORTANTE: Removido GuildMembers porque é intent privilegiada
//  e estava travando o login no Discloud. Isso remove a feature
//  de auto-revoke quando o usuário sai do servidor, mas é uma
//  feature secundária. Use /apagarkey manualmente em vez disso.
// ═══════════════════════════════════════════════════════════════
const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        // GatewayIntentBits.GuildMembers,  ← REMOVIDO (estava travando o login)
    ],
});

// ═══════════════════════════════════════════════════════════════
//  DEBUG: Capturar TODOS os eventos da conexão
// ═══════════════════════════════════════════════════════════════
client.on('debug', (info) => {
    // Filtrar logs muito verbosos do heartbeat
    if (info.includes('Heartbeat') || info.includes('heartbeat')) return;
    console.log(`[DEBUG] ${info}`);
});

client.on('warn', (info) => {
    console.log(`[WARN] ${info}`);
});

client.on('error', (err) => {
    console.error(`[ERROR] Cliente Discord:`, err.message);
});

client.on('shardError', (err) => {
    console.error(`[SHARD ERROR]:`, err.message);
});

client.on('shardDisconnect', (event, id) => {
    console.error(`[SHARD ${id} DISCONNECT] Code: ${event.code}, Reason: ${event.reason}`);
});

client.on('shardReconnecting', (id) => {
    console.log(`[SHARD ${id} RECONNECTING]`);
});

client.on('shardResume', (id, replayed) => {
    console.log(`[SHARD ${id} RESUMED] (${replayed} eventos perdidos)`);
});

client.on('shardReady', (id) => {
    console.log(`[SHARD ${id} READY]`);
});

const TOKEN = process.env.DISCORD_TOKEN;
const ADMIN_ROLE_ID = process.env.ADMIN_ROLE_ID;

client.once('ready', async () => {
    console.log(`✅ Bot logado como ${client.user.tag}`);
    
    initDb().then(() => {
        console.log('✅ MongoDB conectado.');
    }).catch(err => {
        console.error('❌ Erro MongoDB:', err.message);
    });

    // Registrar slash commands
    const commands = [
        { name: 'painel', description: 'Painel de geração de keys (admin)' },
        { name: 'minhakey', description: 'Mostra sua key ativa' },
        {
            name: 'keyinfo', description: 'Info de uma key (admin)',
            options: [{ name: 'key', description: 'Valor da key', type: 3, required: true }]
        },
        { name: 'painelfeedback', description: 'Painel de feedback e tickets (admin)' },
        {
            name: 'falar', description: 'Bot envia mensagem (admin)',
            options: [
                { name: 'canal', description: 'Canal', type: 7, required: true },
                { name: 'mensagem', description: 'Mensagem', type: 3, required: true }
            ]
        },
        {
            name: 'apagarkey', description: 'Apaga key de um usuário (admin)',
            options: [
                { name: 'usuario', description: 'Usuário', type: 6, required: true },
                { name: 'motivo', description: 'Motivo', type: 3, required: false }
            ]
        }
    ];

    const rest = new REST({ version: '10' }).setToken(TOKEN);
    try {
        if (process.env.GUILD_ID) {
            await rest.put(
                Routes.applicationGuildCommands(client.user.id, process.env.GUILD_ID),
                { body: commands }
            );
            console.log('✅ Slash commands registrados (guild).');
        } else {
            await rest.put(
                Routes.applicationCommands(client.user.id),
                { body: commands }
            );
            console.log('✅ Slash commands registrados (global).');
        }
    } catch (err) {
        console.error('❌ Erro ao registrar commands:', err.message);
    }

    // Limpar keys expiradas a cada hora
    setInterval(async () => {
        try {
            const cleaned = await KeyDB.cleanExpiredKeys();
            if (cleaned > 0) console.log(`[DB] ${cleaned} keys expiradas desativadas.`);
        } catch (_) {}
    }, 60 * 60 * 1000);
});

// ═══════════════════════════════════════════════════════════════
//  COMANDOS DE TEXTO (! prefix)
// ═══════════════════════════════════════════════════════════════
client.on('messageCreate', async (message) => {
    if (message.author.bot) return;
    if (!message.content.startsWith('!')) return;

    const args = message.content.slice(1).trim().split(/ +/);
    const command = args.shift().toLowerCase();

    if (!message.member) return;

    const hasRole = ADMIN_ROLE_ID && message.member.roles.cache.has(ADMIN_ROLE_ID);
    const isAdmin = message.member.permissions.has(PermissionFlagsBits.Administrator);
    const isAuthorized = hasRole || isAdmin;

    if (command === 'validar') {
        const discordId = args[0];
        const duration = args[1] ? args[1].toLowerCase() : 'lifetime';
        const validDurations = ['1d', '1m', '1a', 'lifetime'];

        if (!discordId) return message.reply('❌ Uso: `!validar <id> <tempo>`');
        if (!validDurations.includes(duration)) return message.reply('❌ Tempo inválido!');
        if (!isAuthorized) return message.reply('❌ Sem permissão.');

        try {
            const user = await addUser(discordId, duration);
            const expireText = user.expires_at ? `Expira: ${user.expires_at.toLocaleString()}` : 'Lifetime';
            message.reply(`✅ ID \`${discordId}\` validado!\n⏳ ${expireText}`);
        } catch (e) {
            message.reply('❌ Erro.');
        }
    } else if (command === 'resethwid') {
        const discordId = args[0];
        if (!discordId) return message.reply('❌ Uso: `!resethwid <id>`');
        if (!isAuthorized) return message.reply('❌ Sem permissão.');
        try { await resetHwid(discordId); message.reply(`✅ HWID resetado!`); }
        catch (e) { message.reply('❌ Erro.'); }
    } else if (command === 'deletar') {
        const discordId = args[0];
        if (!discordId) return message.reply('❌ Uso: `!deletar <id>`');
        if (!isAuthorized) return message.reply('❌ Sem permissão.');
        try { await deleteUser(discordId); message.reply(`✅ Deletado!`); }
        catch (e) { message.reply('❌ Erro.'); }
    } else if (command === 'logs') {
        if (!isAuthorized) return message.reply('❌ Sem permissão.');
        const limit = parseInt(args[0]) || 50;
        try {
            const logs = await getLogs(limit);
            if (logs.length === 0) return message.reply('📭 Nenhum log.');
            const logText = logs.map(log =>
                `[${log.timestamp}] ${log.discord_id} - ${log.action}`
            ).join('\n');
            message.reply('📋 Logs:\n```\n' + logText.slice(0, 1900) + '\n```');
        } catch (e) { message.reply('❌ Erro.'); }
    } else if (command === 'info') {
        const discordId = args[0];
        if (!discordId) return message.reply('❌ Uso: `!info <id>`');
        if (!isAuthorized) return message.reply('❌ Sem permissão.');
        try {
            const user = await getUser(discordId);
            if (!user) return message.reply('❌ Não encontrado.');
            message.reply(`📋 ID: ${user.discord_id}\nHWID: ${user.hwid || 'Não registrado'}`);
        } catch (e) { message.reply('❌ Erro.'); }
    }
});

// ═══════════════════════════════════════════════════════════════
//  SLASH COMMANDS + BOTÕES + MODAIS
// ═══════════════════════════════════════════════════════════════
client.on(Events.InteractionCreate, async (interaction) => {
    try {
        await handleInteraction(interaction);
    } catch (err) {
        console.error('[Interaction] Erro:', err);
        const msg = {
            embeds: [new EmbedBuilder()
                .setTitle('❌ Erro inesperado')
                .setColor(0xFF4444)
                .setDescription('Algo deu errado.')],
            ephemeral: true
        };
        try {
            if (interaction.deferred || interaction.replied) {
                await interaction.editReply(msg);
            } else {
                await interaction.reply(msg);
            }
        } catch (_) {}
    }
});

async function handleInteraction(interaction) {
    // ── /painel ──
    if (interaction.isChatInputCommand() && interaction.commandName === 'painel') {
        if (!interaction.member.permissions.has('Administrator')) {
            return interaction.reply({ content: '❌ Apenas administradores.', ephemeral: true });
        }
        const embed = new EmbedBuilder()
            .setTitle('🧪 Beta Tester — Acesso Antecipado ao Programa')
            .setDescription(
                '> Você foi selecionado para testar o programa em sua fase **Beta**!\n\n' +
                '**🎁 Durante o Beta o programa é 100% GRATUITO!**\n\n' +
                '**📋 Regras:**\n' +
                '• Cada conta Discord gera **apenas 1 key por semana**\n' +
                '• A key fica vinculada ao seu **PC** no primeiro uso\n' +
                '• Não compartilhe sua key\n' +
                '• Após 7 dias, volte aqui para renovar\n\n' +
                '**💡 Como participar:**\n' +
                '`1.` Clique em **Gerar Key Beta**\n' +
                '`2.` Sua key chegará na sua **DM**\n' +
                '`3.` Abra o programa e cole a key'
            )
            .setColor(0x5865F2)
            .setFooter({ text: 'Beta Tester Program • 100% Gratuito!' })
            .setTimestamp();
        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId('generate_key')
                .setLabel('🧪 Gerar Key Beta')
                .setStyle(ButtonStyle.Primary)
        );
        await interaction.channel.send({ embeds: [embed], components: [row] });
        return interaction.reply({ content: '✅ Painel enviado!', ephemeral: true });
    }

    // ── /minhakey ──
    if (interaction.isChatInputCommand() && interaction.commandName === 'minhakey') {
        const activeKey = await KeyDB.getActiveKeyByDiscordId(interaction.user.id);
        if (!activeKey) {
            return interaction.reply({ content: '❌ Você não tem key ativa.', ephemeral: true });
        }
        const embed = new EmbedBuilder()
            .setTitle('🔑 Sua Key Ativa').setColor(0x00FF88)
            .addFields(
                { name: '🎫 Key', value: `\`${activeKey.key}\`` },
                { name: '⏰ Expira', value: `<t:${activeKey.expires_at}:R>` },
                { name: '💻 HWID', value: activeKey.hwid ? `\`${activeKey.hwid}\`` : '⏳ Não ativada' }
            );
        return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    // ── /keyinfo ──
    if (interaction.isChatInputCommand() && interaction.commandName === 'keyinfo') {
        if (!interaction.member.permissions.has('Administrator')) {
            return interaction.reply({ content: '❌ Sem permissão.', ephemeral: true });
        }
        const keyValue = interaction.options.getString('key');
        const keyData = await KeyDB.getKeyInfo(keyValue);
        if (!keyData) return interaction.reply({ content: '❌ Não encontrada.', ephemeral: true });
        const now = Math.floor(Date.now() / 1000);
        const isValid = keyData.is_active && keyData.expires_at > now;
        const embed = new EmbedBuilder()
            .setTitle('🔍 Info da Key').setColor(isValid ? 0x00FF88 : 0xFF4444)
            .addFields(
                { name: '🎫 Key', value: `\`${keyData.key}\`` },
                { name: '👤 Dono', value: `<@${keyData.discord_id}>`, inline: true },
                { name: '📋 Status', value: isValid ? '✅ Válida' : '❌ Inválida', inline: true },
                { name: '💻 HWID', value: keyData.hwid ? `\`${keyData.hwid}\`` : 'Não vinculado' }
            );
        return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    // ── /falar ──
    if (interaction.isChatInputCommand() && interaction.commandName === 'falar') {
        if (!interaction.member.permissions.has('Administrator')) {
            return interaction.reply({ content: '❌ Sem permissão.', ephemeral: true });
        }
        const canal = interaction.options.getChannel('canal');
        const mensagem = interaction.options.getString('mensagem');
        try {
            await canal.send(mensagem.replace(/\\n/g, '\n'));
            return interaction.reply({ content: `✅ Enviada!`, ephemeral: true });
        } catch (err) {
            return interaction.reply({ content: `❌ Erro: ${err.message}`, ephemeral: true });
        }
    }

    // ── /painelfeedback ──
    if (interaction.isChatInputCommand() && interaction.commandName === 'painelfeedback') {
        if (!interaction.member.permissions.has('Administrator')) {
            return interaction.reply({ content: '❌ Apenas administradores.', ephemeral: true });
        }
        return sendFeedbackPanel(interaction);
    }

    // ── /apagarkey ──
    if (interaction.isChatInputCommand() && interaction.commandName === 'apagarkey') {
        if (!interaction.member.permissions.has('Administrator')) {
            return interaction.reply({ content: '❌ Sem permissão.', ephemeral: true });
        }
        await interaction.deferReply({ ephemeral: true });
        const target = interaction.options.getUser('usuario');
        const motivo = interaction.options.getString('motivo') || 'Não informado';
        const keyAntes = await KeyDB.getAnyActiveKeyByDiscordId(target.id);
        if (!keyAntes) {
            return interaction.editReply({ content: `⚠️ <@${target.id}> não tem key ativa.` });
        }
        await KeyDB.revokeKeysByDiscordId(target.id);
        if (process.env.BETA_ROLE_ID) {
            try {
                const guild = await client.guilds.fetch(process.env.GUILD_ID);
                const member = await guild.members.fetch(target.id);
                if (member.roles.cache.has(process.env.BETA_ROLE_ID)) {
                    await member.roles.remove(process.env.BETA_ROLE_ID);
                }
            } catch (_) {}
        }
        try {
            await target.send({
                embeds: [new EmbedBuilder()
                    .setTitle('🗑️ Sua key foi removida').setColor(0xFF4444)
                    .setDescription('Um administrador removeu sua key.')
                    .addFields({ name: '📋 Motivo', value: motivo })]
            });
        } catch (_) {}
        return interaction.editReply({
            embeds: [new EmbedBuilder()
                .setTitle('✅ Key removida').setColor(0x00FF88)
                .addFields(
                    { name: '👤 Usuário', value: `<@${target.id}>` },
                    { name: '🔑 Key', value: `\`${keyAntes.key}\`` },
                    { name: '📋 Motivo', value: motivo }
                )]
        });
    }

    // ── BOTÃO: Gerar Key ──
    if (interaction.isButton() && interaction.customId === 'generate_key') {
        await interaction.deferReply({ ephemeral: true });
        const discordId = interaction.user.id;
        const discordUsername = interaction.user.username;
        const existingKey = await KeyDB.getActiveKeyByDiscordId(discordId);
        if (existingKey) {
            return interaction.editReply({
                embeds: [new EmbedBuilder()
                    .setTitle('⚠️ Você já tem key ativa!').setColor(0xFFAA00)
                    .setDescription('Aguarde sua key expirar.')
                    .addFields(
                        { name: '🎫 Key', value: `\`${existingKey.key}\`` },
                        { name: '⏰ Expira', value: `<t:${existingKey.expires_at}:R>` }
                    )]
            });
        }
        const keyValue = generateKey(discordId, process.env.KEY_SECRET);
        const { expiresAt } = await KeyDB.createKey(discordId, discordUsername, keyValue);
        if (process.env.HWID_WEBHOOK_URL) {
            await sendKeyGenLog(process.env.HWID_WEBHOOK_URL, {
                keyValue, discordId, discordUsername, expiresAt
            });
        }
        if (process.env.BETA_ROLE_ID) {
            try {
                const guild = await client.guilds.fetch(process.env.GUILD_ID);
                const member = await guild.members.fetch(discordId);
                await member.roles.add(process.env.BETA_ROLE_ID);
            } catch (_) {}
        }
        try {
            await interaction.user.send({
                embeds: [new EmbedBuilder()
                    .setTitle('🧪 Bem-vindo ao Beta Test!').setColor(0x5865F2)
                    .setDescription('**🎁 Programa 100% GRATUITO durante o Beta!**\n\nCole a key abaixo no programa.')
                    .addFields(
                        { name: '🔑 Sua Key', value: `\`\`\`\n${keyValue}\n\`\`\`` },
                        { name: '⏰ Válida por', value: '7 dias', inline: true },
                        { name: '📅 Expira', value: `<t:${expiresAt}:f>`, inline: true }
                    )
                    .setFooter({ text: 'Não compartilhe!' })]
            });
            return interaction.editReply({
                embeds: [new EmbedBuilder()
                    .setTitle('✅ Key enviada!').setColor(0x00FF88)
                    .setDescription('Sua key foi enviada na DM! 📬')]
            });
        } catch (dmErr) {
            return interaction.editReply({
                embeds: [new EmbedBuilder()
                    .setTitle('🧪 Key gerada!').setColor(0x00FF88)
                    .setDescription('⚠️ DM bloqueada. Anote agora:')
                    .addFields(
                        { name: '🔑 Key', value: `\`\`\`\n${keyValue}\n\`\`\`` },
                        { name: '⏰ Expira', value: `<t:${expiresAt}:f>` }
                    )]
            });
        }
    }

    // ── BOTÕES: Feedback / Ticket ──
    if (interaction.isButton() && interaction.customId === 'open_feedback') {
        return handleFeedbackButton(interaction);
    }
    if (interaction.isModalSubmit() && interaction.customId === 'feedback_modal') {
        return handleFeedbackSubmit(interaction, client);
    }
    if (interaction.isButton() && interaction.customId === 'open_ticket') {
        return handleTicketButton(interaction, client);
    }
    if (interaction.isButton() && interaction.customId.startsWith('close_ticket_')) {
        return handleCloseTicket(interaction, client);
    }
}

// ═══════════════════════════════════════════════════════════════
//  Auto-revoke ao sair do servidor REMOVIDO
//  (Precisava da intent privilegiada GuildMembers que estava
//   travando o login. Use /apagarkey manualmente quando alguém
//   sair do servidor.)
// ═══════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════
//  LOGIN
// ═══════════════════════════════════════════════════════════════
console.log('🔐 Conectando ao Discord...');

if (TOKEN && TOKEN !== 'SEU_TOKEN_AQUI') {
    // Timeout de 30s para detectar se o login está travado
    const loginTimeout = setTimeout(() => {
        console.error('❌ TIMEOUT: client.login() demorou mais de 30 segundos!');
        console.error('   Possíveis causas:');
        console.error('   1. Discord rate-limit pelo IP do servidor');
        console.error('   2. Token inválido (resete no Developer Portal)');
        console.error('   3. Bloqueio de WebSocket pelo provedor');
        console.error('   4. Intents privilegiadas desabilitadas');
    }, 30000);

    client.login(TOKEN)
        .then(() => {
            clearTimeout(loginTimeout);
            console.log('✅ client.login() retornou com sucesso!');
        })
        .catch(err => {
            clearTimeout(loginTimeout);
            console.error('❌ ERRO no client.login():');
            console.error('   Mensagem:', err.message);
            console.error('   Código:', err.code || 'N/A');
            console.error('   Status:', err.status || 'N/A');
            
            if (err.message?.includes('disallowed intents') || err.code === 'DisallowedIntents') {
                console.error('\n⚠️  CAUSA: Privileged Intents desabilitadas!');
                console.error('   SOLUÇÃO: https://discord.com/developers/applications');
                console.error('            Sua app → Bot → Privileged Gateway Intents → ATIVE TODAS');
            } else if (err.message?.includes('TOKEN') || err.code === 'TokenInvalid') {
                console.error('\n⚠️  CAUSA: Token inválido!');
                console.error('   SOLUÇÃO: Reset Token no Discord Developer Portal');
            } else {
                console.error('\nStack:', err.stack);
            }
        });
} else {
    console.error('❌ DISCORD_TOKEN não configurado!');
}


// ═══════════════════════════════════════════════════════════════
//  SERVIDOR HTTP (API) - Para o programa C++ validar keys
// ═══════════════════════════════════════════════════════════════
const app = express();
const port = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// POST /auth - Validar key do programa C++
app.post('/auth', async (req, res) => {
    const { key, hwid } = req.body || {};
    if (!key || !hwid) {
        return res.status(400).json({ success: false, reason: 'MISSING_FIELDS' });
    }
    try {
        const result = await KeyDB.bindHWID(key, hwid);
        if (process.env.HWID_WEBHOOK_URL) {
            const keyData = await KeyDB.getKeyInfo(key);
            sendHWIDLog(process.env.HWID_WEBHOOK_URL, {
                keyValue: key, hwid,
                discordId: keyData?.discord_id || 'unknown',
                discordUsername: keyData?.discord_username || 'unknown',
                timestamp: Date.now(),
                success: result.success,
                reason: result.reason
            }).catch(() => {});
        }
        if (result.success) {
            return res.status(200).json({
                success: true,
                username: result.discordUsername,
                discord_id: result.discordId,
                expires_at: result.expiresAt
            });
        } else {
            return res.status(401).json({ success: false, reason: result.reason });
        }
    } catch (error) {
        console.error('Erro em /auth:', error);
        return res.status(500).json({ success: false, reason: 'INTERNAL_ERROR' });
    }
});

// Healthchecks
app.get('/', (req, res) => res.json({ status: 'ok', service: 'auth-bot' }));
app.get('/health', (req, res) => res.json({ status: 'ok' }));

app.listen(port, '0.0.0.0', () => {
    console.log(`✅ Servidor HTTP rodando na porta ${port}`);
});
