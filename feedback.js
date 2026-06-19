const {
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
    ChannelType,
    PermissionFlagsBits
} = require('discord.js');

// ─────────────────────────────────────────────────────────────
//  PAINEL DE FEEDBACK + TICKET
//  Comando: /painelfeedback
// ─────────────────────────────────────────────────────────────
async function sendFeedbackPanel(interaction) {
    const embed = new EmbedBuilder()
        .setTitle('📋 Central de Feedback & Suporte')
        .setDescription(
            '**💬 Enviar Feedback** — somente Beta Testers\n' +
            'Já testou o programa? Conta pra gente o que achou!\n' +
            'Pode enviar texto, imagens e vídeos — tudo ajuda no desenvolvimento.\n' +
            '> ⚠️ Precisa ter o cargo **Beta Tester** (gerado ao pegar sua key).\n\n' +
            '**🎫 Abrir Ticket** — aberto a todos\n' +
            'Tem dúvida, problema ou precisa de suporte?\n' +
            'Abra um ticket e nossa equipe te responde em breve.\n\n' +
            '> 🧪 O programa está em **fase Beta** e é **100% gratuito**.\n' +
            '> Seu feedback é o que move o desenvolvimento!'
        )
        .setColor(0x5865F2)
        .setFooter({ text: 'Beta Tester Program • Sua opinião importa!' })
        .setTimestamp();

    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId('open_feedback')
            .setLabel('💬 Enviar Feedback')
            .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
            .setCustomId('open_ticket')
            .setLabel('🎫 Abrir Ticket')
            .setStyle(ButtonStyle.Secondary)
    );

    await interaction.channel.send({ embeds: [embed], components: [row] });
    await interaction.reply({ content: '✅ Painel enviado!', ephemeral: true });
}

// ─────────────────────────────────────────────────────────────
//  BOTÃO: Abrir modal de feedback
// ─────────────────────────────────────────────────────────────
async function handleFeedbackButton(interaction) {
    // Verificar se o usuário tem o cargo de Beta Tester
    if (process.env.BETA_ROLE_ID) {
        const hasBetaRole = interaction.member.roles.cache.has(process.env.BETA_ROLE_ID);
        if (!hasBetaRole) {
            return interaction.reply({
                embeds: [
                    new EmbedBuilder()
                        .setTitle('❌ Acesso negado')
                        .setColor(0xFF4444)
                        .setDescription(
                            'Apenas **Beta Testers** podem enviar feedback.\n\n' +
                            'Você ainda não gerou sua key de acesso!\n' +
                            'Vá até o canal de keys, gere sua key e teste o programa primeiro.\n\n' +
                            '> Se tiver um problema sem ter testado ainda, use o botão **🎫 Abrir Ticket**.'
                        )
                        .setFooter({ text: 'Gere sua key para se tornar um Beta Tester!' })
                ],
                ephemeral: true
            });
        }
    }
    const modal = new ModalBuilder()
        .setCustomId('feedback_modal')
        .setTitle('💬 Enviar Feedback do Beta');

    const avaliacaoInput = new TextInputBuilder()
        .setCustomId('feedback_avaliacao')
        .setLabel('Avaliação geral (1 a 10)')
        .setStyle(TextInputStyle.Short)
        .setPlaceholder('Ex: 8')
        .setRequired(true)
        .setMaxLength(2);

    const textoInput = new TextInputBuilder()
        .setCustomId('feedback_texto')
        .setLabel('O que você achou? Conte tudo!')
        .setStyle(TextInputStyle.Paragraph)
        .setPlaceholder('Funcionalidades, bugs encontrados, o que gostou, o que faltou...')
        .setRequired(true)
        .setMaxLength(1000);

    const bugInput = new TextInputBuilder()
        .setCustomId('feedback_bugs')
        .setLabel('Bugs encontrados (opcional)')
        .setStyle(TextInputStyle.Paragraph)
        .setPlaceholder('Descreva qualquer erro ou comportamento estranho que encontrou.')
        .setRequired(false)
        .setMaxLength(500);

    const sugestaoInput = new TextInputBuilder()
        .setCustomId('feedback_sugestao')
        .setLabel('Sugestões de melhoria (opcional)')
        .setStyle(TextInputStyle.Paragraph)
        .setPlaceholder('Tem alguma ideia ou função que gostaria de ver no programa?')
        .setRequired(false)
        .setMaxLength(500);

    modal.addComponents(
        new ActionRowBuilder().addComponents(avaliacaoInput),
        new ActionRowBuilder().addComponents(textoInput),
        new ActionRowBuilder().addComponents(bugInput),
        new ActionRowBuilder().addComponents(sugestaoInput)
    );

    await interaction.showModal(modal);
}

// ─────────────────────────────────────────────────────────────
//  MODAL SUBMIT: Receber feedback e postar no canal
// ─────────────────────────────────────────────────────────────
async function handleFeedbackSubmit(interaction, client) {
    await interaction.deferReply({ ephemeral: true });

    const avaliacao = interaction.fields.getTextInputValue('feedback_avaliacao');
    const texto     = interaction.fields.getTextInputValue('feedback_texto');
    const bugs      = interaction.fields.getTextInputValue('feedback_bugs');
    const sugestao  = interaction.fields.getTextInputValue('feedback_sugestao');

    // Converter avaliação para estrelas
    const nota = parseInt(avaliacao) || 0;
    const estrelas = nota >= 1 && nota <= 10
        ? '⭐'.repeat(Math.round(nota / 2)) + ` (${nota}/10)`
        : avaliacao + '/10';

    const embed = new EmbedBuilder()
        .setTitle('📋 Novo Feedback Recebido!')
        .setColor(0x5865F2)
        .setAuthor({
            name: `${interaction.user.username}`,
            iconURL: interaction.user.displayAvatarURL()
        })
        .addFields(
            { name: '⭐ Avaliação', value: estrelas, inline: false },
            { name: '💬 Opinião', value: texto, inline: false }
        )
        .setFooter({ text: `ID: ${interaction.user.id} • Beta Tester Program` })
        .setTimestamp();

    if (bugs) {
        embed.addFields({ name: '🐛 Bugs Encontrados', value: bugs, inline: false });
    }
    if (sugestao) {
        embed.addFields({ name: '💡 Sugestões', value: sugestao, inline: false });
    }

    // Postar no canal de feedback
    try {
        const feedbackChannel = await client.channels.fetch(process.env.FEEDBACK_CHANNEL_ID);
        const msg = await feedbackChannel.send({
            content: `📬 Feedback de <@${interaction.user.id}>`,
            embeds: [embed]
        });

        // Adicionar reações para a equipe reagir
        await msg.react('👍');
        await msg.react('👎');

        await interaction.editReply({
            embeds: [
                new EmbedBuilder()
                    .setTitle('✅ Feedback enviado!')
                    .setColor(0x00FF88)
                    .setDescription(
                        'Obrigado por contribuir com o desenvolvimento! 🙏\n\n' +
                        '**Quer complementar com imagem ou vídeo?**\n' +
                        `Envie diretamente no canal <#${process.env.FEEDBACK_CHANNEL_ID}> respondendo sua mensagem de feedback.`
                    )
                    .setFooter({ text: 'Seu feedback ajuda muito!' })
            ]
        });
    } catch (err) {
        console.error('[Feedback] Erro ao postar feedback:', err.message);
        await interaction.editReply({
            content: '❌ Erro ao enviar feedback. Tente postar diretamente no canal de feedback.'
        });
    }
}

// ─────────────────────────────────────────────────────────────
//  BOTÃO: Abrir Ticket
// ─────────────────────────────────────────────────────────────
async function handleTicketButton(interaction, client) {
    await interaction.deferReply({ ephemeral: true });

    const guild  = interaction.guild;
    const user   = interaction.user;

    // Verificar se já tem ticket aberto
    const existing = guild.channels.cache.find(
        c => c.name === `ticket-${user.username.toLowerCase().replace(/[^a-z0-9]/g, '')}` ||
             c.topic === `ticket:${user.id}`
    );

    if (existing) {
        return interaction.editReply({
            embeds: [
                new EmbedBuilder()
                    .setTitle('⚠️ Ticket já aberto!')
                    .setColor(0xFFAA00)
                    .setDescription(`Você já tem um ticket aberto: <#${existing.id}>\n\nFinalize ele antes de abrir outro.`)
            ]
        });
    }

    // Montar permissões do canal do ticket
    const permissionOverwrites = [
        {
            id: guild.roles.everyone,
            deny: [PermissionFlagsBits.ViewChannel]
        },
        {
            id: user.id,
            allow: [
                PermissionFlagsBits.ViewChannel,
                PermissionFlagsBits.SendMessages,
                PermissionFlagsBits.AttachFiles,
                PermissionFlagsBits.EmbedLinks,
                PermissionFlagsBits.ReadMessageHistory
            ]
        }
    ];

    if (process.env.SUPPORT_ROLE_ID) {
        permissionOverwrites.push({
            id: process.env.SUPPORT_ROLE_ID,
            allow: [
                PermissionFlagsBits.ViewChannel,
                PermissionFlagsBits.SendMessages,
                PermissionFlagsBits.AttachFiles,
                PermissionFlagsBits.EmbedLinks,
                PermissionFlagsBits.ReadMessageHistory,
                PermissionFlagsBits.ManageMessages
            ]
        });
    }

    try {
        const ticketChannel = await guild.channels.create({
            name: `ticket-${user.username.toLowerCase().replace(/[^a-z0-9]/g, '').substring(0, 20)}`,
            type: ChannelType.GuildText,
            topic: `ticket:${user.id}`,
            parent: process.env.TICKET_CATEGORY_ID || null,
            permissionOverwrites
        });

        const ticketEmbed = new EmbedBuilder()
            .setTitle('🎫 Ticket Aberto')
            .setColor(0x5865F2)
            .setDescription(
                `Olá <@${user.id}>, seu ticket foi criado!\n\n` +
                '**Descreva seu problema com o máximo de detalhes possível:**\n' +
                '• Qual é o problema?\n' +
                '• Quando acontece?\n' +
                '• Já tentou alguma solução?\n\n' +
                'Você pode enviar **imagens, vídeos e arquivos** aqui dentro.\n' +
                'Nossa equipe vai responder em breve! 🙏'
            )
            .setFooter({ text: 'Clique em Fechar Ticket quando o problema for resolvido.' })
            .setTimestamp();

        const closeRow = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId(`close_ticket_${user.id}`)
                .setLabel('🔒 Fechar Ticket')
                .setStyle(ButtonStyle.Danger)
        );

        const supportMention = process.env.SUPPORT_ROLE_ID
            ? `<@&${process.env.SUPPORT_ROLE_ID}>`
            : '';

        await ticketChannel.send({
            content: `${supportMention} <@${user.id}>`,
            embeds: [ticketEmbed],
            components: [closeRow]
        });

        await interaction.editReply({
            embeds: [
                new EmbedBuilder()
                    .setTitle('✅ Ticket criado!')
                    .setColor(0x00FF88)
                    .setDescription(`Seu ticket foi aberto em <#${ticketChannel.id}>.\nVá até lá e descreva seu problema!`)
            ]
        });

    } catch (err) {
        console.error('[Ticket] Erro ao criar ticket:', err.message);
        await interaction.editReply({
            content: '❌ Erro ao criar ticket. Verifique se o bot tem permissão para criar canais e se `TICKET_CATEGORY_ID` está configurado.'
        });
    }
}

// ─────────────────────────────────────────────────────────────
//  BOTÃO: Fechar Ticket
// ─────────────────────────────────────────────────────────────
async function handleCloseTicket(interaction, client) {
    await interaction.deferReply();

    const channel = interaction.channel;
    const closedBy = interaction.user;

    if (!channel.topic || !channel.topic.startsWith('ticket:')) {
        return interaction.editReply({ content: '❌ Este canal não é um ticket.' });
    }

    const ticketOwnerId = channel.topic.replace('ticket:', '');

    const isSupportMember = process.env.SUPPORT_ROLE_ID &&
        interaction.member.roles.cache.has(process.env.SUPPORT_ROLE_ID);
    const isOwner = closedBy.id === ticketOwnerId;
    const isAdmin = interaction.member.permissions.has(PermissionFlagsBits.Administrator);

    if (!isOwner && !isSupportMember && !isAdmin) {
        return interaction.editReply({ content: '❌ Apenas o dono do ticket ou a equipe de suporte pode fechar.' });
    }

    const closeEmbed = new EmbedBuilder()
        .setTitle('🔒 Ticket Fechado')
        .setColor(0xFF4444)
        .setDescription(`Ticket fechado por <@${closedBy.id}>.\nO canal será deletado em **5 segundos**.`)
        .setTimestamp();

    await interaction.editReply({ embeds: [closeEmbed] });

    try {
        const owner = await client.users.fetch(ticketOwnerId);
        await owner.send({
            embeds: [
                new EmbedBuilder()
                    .setTitle('🔒 Seu ticket foi fechado')
                    .setColor(0xFF4444)
                    .setDescription(
                        `Seu ticket no servidor foi fechado por <@${closedBy.id}>.\n\n` +
                        'Se o problema não foi resolvido, abra um novo ticket.'
                    )
                    .setTimestamp()
            ]
        });
    } catch (_) { /* DM bloqueada */ }

    setTimeout(async () => {
        try { await channel.delete(); } catch (_) {}
    }, 5000);
}

module.exports = {
    sendFeedbackPanel,
    handleFeedbackButton,
    handleFeedbackSubmit,
    handleTicketButton,
    handleCloseTicket
};
