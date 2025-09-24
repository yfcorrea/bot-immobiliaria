const sendPresence = async (ctx, provider, type) => {
    try {
        if (provider?.vendor?.sendPresenceUpdate && ctx?.key?.remoteJid) {
            await provider.vendor.sendPresenceUpdate(type, ctx.key.remoteJid);
        }
    } catch (error) {
        console.error(`Error al enviar presencia '${type}':`, error);
    }
};

const typing = async (ctx, provider) => {
    await sendPresence(ctx, provider, 'composing');
};

const recording = async (ctx, provider) => {
    await sendPresence(ctx, provider, 'recording');
};

export { typing, recording };