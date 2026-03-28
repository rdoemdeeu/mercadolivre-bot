// ============================================
// MERCADO LIVRE AFILIADO PRO - TELEGRAM BOT
// VERSÃO COM SUPORTE A LINK DE AFILIADO (1 LINK)
// ============================================

require('dotenv').config();
const { Telegraf, Markup } = require('telegraf');
const axios = require('axios');
const cheerio = require('cheerio');
const { createCanvas, loadImage } = require('canvas');

const bot = new Telegraf(process.env.BOT_TOKEN);

// ===== CONFIGURAÇÕES PADRÃO =====
const CONFIG_PADRAO = {
    cupom: "ML10",
    descontoPercentual: 15,
    compraMinima: 50,
    descontoMaximo: 100,
    whatsappLink: "https://4gameplay7.com.br/zap",
    telegramLink: "https://4gameplay7.com.br/telegram",
    siteLink: "https://4gameplay7.com.br"
};

// Armazenar configurações por usuário
const userConfigs = new Map();
const userData = new Map();
const userWaiting = new Map();

// ===== CÁLCULO DE PREÇO =====
function calcularPrecoFinal(precoOriginal, config) {
    if (precoOriginal < config.compraMinima) {
        return {
            precoFinal: precoOriginal,
            descontoAplicado: 0,
            percentualAplicado: 0,
            motivo: "compra_minima"
        };
    }
    let descontoReais = precoOriginal * (config.descontoPercentual / 100);
    if (descontoReais > config.descontoMaximo) descontoReais = config.descontoMaximo;
    const precoFinal = precoOriginal - descontoReais;
    const percentualAplicado = Math.round((descontoReais / precoOriginal) * 100);
    return {
        precoFinal,
        descontoAplicado: descontoReais,
        percentualAplicado,
        motivo: "desconto_aplicado"
    };
}

// ===== OTIMIZAÇÃO DE TÍTULO =====
function otimizarTitulo(titulo) {
    if (!titulo) return null;
    let texto = titulo.toLowerCase();
    const stopwords = [
        "promoção", "imperdível", "oferta", "barato", "top",
        "incrível", "original", "100%", "novo", "super",
        "frete", "grátis", "desconto", "melhor", "qualidade"
    ];
    stopwords.forEach(p => {
        texto = texto.replace(new RegExp(`\\b${p}\\b`, "gi"), "");
    });
    texto = texto.replace(/\s+/g, " ").trim();
    const palavras = texto.split(" ");
    const marcas = [
        "samsung", "apple", "iphone", "xiaomi", "motorola",
        "nike", "adidas", "lg", "sony", "asus", "lenovo",
        "dell", "hp", "acer", "intel", "amd", "kingston"
    ];
    let marca = null, specs = [], resto = [];
    palavras.forEach(p => {
        if (marcas.includes(p)) marca = p;
        else if (/\d+(gb|tb|g|ram|mb)/i.test(p)) specs.push(p.toUpperCase());
        else resto.push(p);
    });
    let resultado = [];
    if (marca) resultado.push(marca.charAt(0).toUpperCase() + marca.slice(1));
    if (specs.length) resultado.push(...specs);
    resultado.push(...resto);
    let resultadoFinal = resultado.join(" ");
    if (resultadoFinal.length > 65) resultadoFinal = resultadoFinal.substring(0, 65);
    return resultadoFinal || titulo;
}

// ===== CAPTURA DE PREÇO (genérico) =====
function parsePrice(text) {
    if (!text) return null;
    const cleaned = text.replace(/[R$\s]/g, '').replace(/\./g, '').replace(',', '.');
    const value = parseFloat(cleaned);
    return isNaN(value) ? null : value;
}

// ===== EXTRAI LINK DO PRODUTO DA PÁGINA DE PERFIL SOCIAL =====
async function extrairLinkProdutoSocial(url) {
    try {
        const response = await axios.get(url, {
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }
        });
        const $ = cheerio.load(response.data);

        // Busca o primeiro link do botão "Ir para produto"
        // Seletor: .poly-component__link--action-link (ou classe que contenha "action-link")
        let linkProduto = $('.poly-component__link--action-link').first().attr('href');
        if (!linkProduto) {
            // Tenta encontrar qualquer link dentro do card principal que pareça ser o produto
            linkProduto = $('.poly-card--xlarge .poly-component__title').first().closest('a').attr('href');
        }
        if (!linkProduto) {
            throw new Error('Não foi possível encontrar o link do produto na página');
        }

        // Garantir que é uma URL absoluta
        if (linkProduto.startsWith('/')) {
            linkProduto = 'https://www.mercadolivre.com.br' + linkProduto;
        }

        return linkProduto;
    } catch (error) {
        throw new Error(`Erro ao extrair link do produto: ${error.message}`);
    }
}

// ===== CAPTURA DE PRODUTO (original) =====
async function capturarProduto(url, config) {
    try {
        const response = await axios.get(url, {
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }
        });
        const $ = cheerio.load(response.data);
        
        let titulo = $('.ui-pdp-title').first().text().trim();
        if (!titulo) titulo = $('h1').first().text().trim();
        if (!titulo) titulo = $('meta[property="og:title"]').attr('content');
        if (!titulo) titulo = $('title').text();
        
        let preco = null;
        const mainContainer = $('.ui-pdp-price__main-container');
        if (mainContainer.length) {
            const priceEl = mainContainer.find('.andes-money-amount:not(.andes-money-amount--previous)').first();
            if (priceEl.length) {
                const fraction = priceEl.find('.andes-money-amount__fraction');
                const cents = priceEl.find('.andes-money-amount__cents');
                if (fraction.length) {
                    let value = fraction.text();
                    if (cents.length) value += ',' + cents.text();
                    preco = parsePrice(value);
                }
            }
        }
        if (!preco) {
            const secondLine = $('.ui-pdp-price__second-line');
            if (secondLine.length) {
                const priceEl = secondLine.find('.andes-money-amount:not(.andes-money-amount--previous)').first();
                if (priceEl.length) {
                    const fraction = priceEl.find('.andes-money-amount__fraction');
                    const cents = priceEl.find('.andes-money-amount__cents');
                    if (fraction.length) {
                        let value = fraction.text();
                        if (cents.length) value += ',' + cents.text();
                        preco = parsePrice(value);
                    }
                }
            }
        }
        if (!preco) {
            const allPrices = [];
            $('.andes-money-amount:not(.andes-money-amount--previous)').each((i, el) => {
                const fraction = $(el).find('.andes-money-amount__fraction');
                const cents = $(el).find('.andes-money-amount__cents');
                if (fraction.length) {
                    let value = fraction.text();
                    if (cents.length) value += ',' + cents.text();
                    const parsed = parsePrice(value);
                    if (parsed && parsed > 0) allPrices.push(parsed);
                }
            });
            if (allPrices.length) preco = Math.min(...allPrices);
        }
        
        let imagem = $('.ui-pdp-gallery__figure img').first().attr('data-zoom');
        if (!imagem) imagem = $('img[data-zoom]').first().attr('data-zoom');
        if (!imagem) imagem = $('meta[property="og:image"]').attr('content');
        if (imagem && imagem.startsWith('//')) imagem = 'https:' + imagem;
        
        const calculo = calcularPrecoFinal(preco, config);
        const tituloOtimizado = otimizarTitulo(titulo);
        
        return {
            success: true,
            titulo: tituloOtimizado,
            precoOriginal: preco,
            precoFinal: calculo.precoFinal,
            descontoAplicado: calculo.descontoAplicado,
            percentualDesconto: calculo.percentualAplicado,
            motivo: calculo.motivo,
            imagem,
            cupom: config.cupom
        };
    } catch (error) {
        return { success: false, error: error.message };
    }
}

// ===== AUXILIAR ROUNDRECT =====
function drawRoundRect(ctx, x, y, w, h, r) {
    if (w < 2 * r) r = w / 2;
    if (h < 2 * r) r = h / 2;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
}

// ===== GERAR IMAGEM =====
async function gerarImagemProduto(produto, config) {
    const canvas = createCanvas(800, 800);
    const ctx = canvas.getContext('2d');
    
    const gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    gradient.addColorStop(0, '#001f3f');
    gradient.addColorStop(0.5, '#005a9c');
    gradient.addColorStop(1, '#00a8ff');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    ctx.font = 'bold 38px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = '#FFD700';
    ctx.textAlign = 'center';
    ctx.fillText('⚡ GAME OVER ⚡', canvas.width/2, 48);
    ctx.font = 'bold 24px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('PREÇOS ALTOS ACABARAM!', canvas.width/2, 85);
    
    const imgSize = 520;
    const imgX = (canvas.width - imgSize) / 2;
    const imgY = 105;
    
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(imgX, imgY, imgSize, imgSize);
    ctx.strokeStyle = '#FFD700';
    ctx.lineWidth = 5;
    ctx.strokeRect(imgX, imgY, imgSize, imgSize);
    
    try {
        const imgBuffer = await axios.get(produto.imagem, { responseType: 'arraybuffer' });
        const img = await loadImage(Buffer.from(imgBuffer.data));
        const imgMaxSize = imgSize - 40;
        const aspect = img.width / img.height;
        let drawWidth = imgMaxSize, drawHeight = imgMaxSize;
        let offsetX = imgX + 20, offsetY = imgY + 20;
        if (aspect > 1) {
            drawHeight = imgMaxSize / aspect;
            offsetY = imgY + 20 + (imgMaxSize - drawHeight) / 2;
        } else {
            drawWidth = imgMaxSize * aspect;
            offsetX = imgX + 20 + (imgMaxSize - drawWidth) / 2;
        }
        ctx.drawImage(img, offsetX, offsetY, drawWidth, drawHeight);
    } catch(e) {
        ctx.fillStyle = '#f0f0f0';
        ctx.fillRect(imgX + 20, imgY + 20, imgSize - 40, imgSize - 40);
        ctx.fillStyle = '#666';
        ctx.font = 'bold 20px Arial';
        ctx.fillText('📸 SEM IMAGEM', canvas.width/2, imgY + imgSize/2);
    }
    
    if (produto.percentualDesconto >= 5 && produto.motivo !== "compra_minima") {
        const raio = 48;
        const seloX = imgX + imgSize - raio - 10;
        const seloY = imgY + raio + 10;
        ctx.beginPath();
        ctx.arc(seloX, seloY, raio, 0, 2 * Math.PI);
        ctx.fillStyle = '#FF0000';
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.font = `bold ${raio * 0.55}px "Poppins", Arial, sans-serif`;
        ctx.fillStyle = "#FFFFFF";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(`-${produto.percentualDesconto}%`, seloX, seloY);
    }
    
    ctx.font = 'bold 52px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = '#FFD700';
    ctx.textAlign = 'left';
    ctx.fillText(`R$ ${formatarPrecoBR(produto.precoFinal)}`, imgX + 20, imgY + imgSize - 20);
    
    if (produto.motivo === "compra_minima") {
        ctx.font = 'bold 16px "Segoe UI", Arial, sans-serif';
        ctx.fillStyle = '#FFA500';
        ctx.fillText(`⚠️ Compra mínima: R$ ${formatarPrecoBR(config.compraMinima)}`, imgX + 20, imgY + imgSize - 55);
    }
    
    ctx.font = 'bold 20px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    let tituloExibido = produto.titulo;
    if (tituloExibido.length > 38) tituloExibido = tituloExibido.substring(0, 35) + '...';
    ctx.fillText(tituloExibido, canvas.width/2, imgY + imgSize + 38);
    
    if (produto.cupom && produto.motivo !== "compra_minima") {
        ctx.fillStyle = 'rgba(255, 0, 0, 0.85)';
        drawRoundRect(ctx, 200, imgY + imgSize + 58, 400, 36, 18);
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        drawRoundRect(ctx, 200, imgY + imgSize + 58, 400, 36, 18);
        ctx.stroke();
        ctx.font = 'bold 20px "Segoe UI", Arial, sans-serif';
        ctx.fillStyle = '#FFD700';
        ctx.fillText('🏷️ CUPOM:', 260, imgY + imgSize + 83);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 22px "Segoe UI", Arial, sans-serif';
        ctx.fillText(produto.cupom, 440, imgY + imgSize + 83);
    }
    
    ctx.font = 'bold 18px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('WWW.4GAMEPLAY7.COM.BR', canvas.width/2, canvas.height - 28);
    ctx.font = 'bold 14px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.textAlign = 'right';
    ctx.fillText('@4gameplay7 • OFERTA RELÂMPAGO', canvas.width - 20, canvas.height - 10);
    
    return canvas.toBuffer();
}

function formatarPrecoBR(valor) {
    if (!valor) return "0,00";
    return valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatarTextoCompleto(produto, linkAfiliado, config) {
    const precoFormatado = formatarPrecoBR(produto.precoFinal);
    const economiaFormatada = formatarPrecoBR(produto.descontoAplicado);
    
    let texto = `[ML] ${produto.titulo}\n\n`;
    texto += `💰 R$ ${precoFormatado}\n`;
    
    if (produto.motivo !== "compra_minima" && produto.percentualDesconto > 0) {
        texto += `🔥 ${produto.percentualDesconto}% OFF\n`;
        texto += `💸 Economia: R$ ${economiaFormatada}\n`;
    }
    
    if (produto.cupom && produto.motivo !== "compra_minima") {
        texto += `🏷️ CUPOM: ${produto.cupom}\n`;
    }
    
    texto += `\n🔗 ${linkAfiliado}\n\n`;
    
    texto += `⚠️ Preços e estoque sujeitos a alteração sem aviso prévio.\n`;
    texto += `⏳ Cupons por tempo limitado.\n\n`;
    texto += `📱 QUER MAIS OFERTAS EM TEMPO REAL?\n\n`;
    texto += `💬 WhatsApp: ${config.whatsappLink}\n`;
    texto += `🚀 Telegram: ${config.telegramLink}\n`;
    texto += `🌐 Site: ${config.siteLink}\n\n`;
    texto += `👉 Ative as notificações e não perca nenhuma promoção!`;
    
    return texto;
}

function formatarTextoSimples(produto, linkAfiliado, config) {
    let texto = `[ML] ${produto.titulo}\n`;
    texto += `💰 R$ ${formatarPrecoBR(produto.precoFinal)}`;
    if (produto.motivo === "compra_minima") {
        texto += `\n⚠️ Compra mínima: R$ ${formatarPrecoBR(config.compraMinima)}`;
    } else if (produto.descontoAplicado > 0) {
        texto += ` | Economia: R$ ${formatarPrecoBR(produto.descontoAplicado)} (${produto.percentualDesconto}% off)`;
    }
    if (produto.cupom && produto.motivo !== "compra_minima") texto += `\n🎟️ CUPOM: ${produto.cupom}`;
    texto += `\n🔗 ${linkAfiliado}`;
    return texto;
}

// ===== MENU PRINCIPAL =====
async function mostrarMenu(ctx, userId) {
    const config = userConfigs.get(userId) || CONFIG_PADRAO;
    const menu = Markup.inlineKeyboard([
        [Markup.button.callback('🏷️ Cupom', 'edit_cupom'), Markup.button.callback('📉 Desconto %', 'edit_desconto')],
        [Markup.button.callback('🛒 Compra Mínima', 'edit_minimo'), Markup.button.callback('💰 Desconto Máx', 'edit_maximo')],
        [Markup.button.callback('📊 Ver Configurações', 'ver_config'), Markup.button.callback('🔄 Resetar', 'reset_config')],
        [Markup.button.callback('❌ Fechar Menu', 'fechar_menu')]
    ]);
    await ctx.replyWithMarkdown(
        `*⚙️ MENU DE CONFIGURAÇÃO*\n\n` +
        `🏷️ *Cupom:* ${config.cupom}\n` +
        `📉 *Desconto:* ${config.descontoPercentual}%\n` +
        `🛒 *Compra mínima:* R$ ${formatarPrecoBR(config.compraMinima)}\n` +
        `💰 *Desconto máximo:* R$ ${formatarPrecoBR(config.descontoMaximo)}\n\n` +
        `Clique nos botões abaixo para configurar:`,
        menu
    );
}

bot.start(async (ctx) => { await mostrarMenu(ctx, ctx.from.id); });
bot.command('menu', async (ctx) => { await mostrarMenu(ctx, ctx.from.id); });
bot.command('config', async (ctx) => {
    const config = userConfigs.get(ctx.from.id) || CONFIG_PADRAO;
    await ctx.replyWithMarkdown(
        `*📊 SUAS CONFIGURAÇÕES*\n\n` +
        `🏷️ *Cupom:* ${config.cupom}\n` +
        `📉 *Desconto:* ${config.descontoPercentual}%\n` +
        `🛒 *Compra mínima:* R$ ${formatarPrecoBR(config.compraMinima)}\n` +
        `💰 *Desconto máximo:* R$ ${formatarPrecoBR(config.descontoMaximo)}\n\n` +
        `Digite /menu para abrir o menu de configuração.`
    );
});

// ===== CALLBACKS DO MENU =====
bot.action('edit_cupom', async (ctx) => {
    userWaiting.set(ctx.from.id, 'cupom');
    await ctx.answerCbQuery();
    await ctx.reply('✏️ *Digite o novo cupom:*\n\nExemplo: `ML10` ou `OFERTA20`', { parse_mode: 'Markdown' });
});
bot.action('edit_desconto', async (ctx) => {
    userWaiting.set(ctx.from.id, 'desconto');
    await ctx.answerCbQuery();
    await ctx.reply('✏️ *Digite o percentual de desconto:*\n\nExemplo: `15` (para 15%)', { parse_mode: 'Markdown' });
});
bot.action('edit_minimo', async (ctx) => {
    userWaiting.set(ctx.from.id, 'minimo');
    await ctx.answerCbQuery();
    await ctx.reply('✏️ *Digite o valor da compra mínima:*\n\nExemplo: `50` (para R$ 50,00)', { parse_mode: 'Markdown' });
});
bot.action('edit_maximo', async (ctx) => {
    userWaiting.set(ctx.from.id, 'maximo');
    await ctx.answerCbQuery();
    await ctx.reply('✏️ *Digite o valor do desconto máximo:*\n\nExemplo: `100` (para R$ 100,00)', { parse_mode: 'Markdown' });
});
bot.action('ver_config', async (ctx) => {
    const config = userConfigs.get(ctx.from.id) || CONFIG_PADRAO;
    await ctx.answerCbQuery();
    await ctx.replyWithMarkdown(
        `*📊 SUAS CONFIGURAÇÕES*\n\n` +
        `🏷️ *Cupom:* ${config.cupom}\n` +
        `📉 *Desconto:* ${config.descontoPercentual}%\n` +
        `🛒 *Compra mínima:* R$ ${formatarPrecoBR(config.compraMinima)}\n` +
        `💰 *Desconto máximo:* R$ ${formatarPrecoBR(config.descontoMaximo)}`
    );
});
bot.action('reset_config', async (ctx) => {
    userConfigs.delete(ctx.from.id);
    await ctx.answerCbQuery('✅ Configurações resetadas!');
    await ctx.replyWithMarkdown(
        `✅ *Configurações resetadas para o padrão!*\n\n` +
        `🏷️ Cupom: ${CONFIG_PADRAO.cupom}\n` +
        `📉 Desconto: ${CONFIG_PADRAO.descontoPercentual}%\n` +
        `🛒 Compra mínima: R$ ${formatarPrecoBR(CONFIG_PADRAO.compraMinima)}\n` +
        `💰 Desconto máximo: R$ ${formatarPrecoBR(CONFIG_PADRAO.descontoMaximo)}`
    );
    await mostrarMenu(ctx, ctx.from.id);
});
bot.action('fechar_menu', async (ctx) => {
    await ctx.answerCbQuery('Menu fechado');
    try { await ctx.deleteMessage(); } catch(e) {}
});

// ===== PROCESSAMENTO DO LINK (agora com extração de link do perfil) =====
bot.on('text', async (ctx) => {
    const message = ctx.message.text;
    const userId = ctx.from.id;
    
    // Se estiver aguardando configuração (menu)
    if (userWaiting.has(userId)) {
        const campo = userWaiting.get(userId);
        userWaiting.delete(userId);
        if (!userConfigs.has(userId)) userConfigs.set(userId, { ...CONFIG_PADRAO });
        const config = userConfigs.get(userId);
        switch (campo) {
            case 'cupom':
                config.cupom = message.trim();
                await ctx.reply(`✅ *Cupom definido com sucesso!*\n\n🏷️ Novo cupom: *${config.cupom}*`, { parse_mode: 'Markdown' });
                break;
            case 'desconto':
                const desconto = parseFloat(message);
                if (isNaN(desconto) || desconto < 0 || desconto > 100) {
                    await ctx.reply('❌ *Valor inválido!* Digite um número entre 0 e 100.', { parse_mode: 'Markdown' });
                    return;
                }
                config.descontoPercentual = desconto;
                await ctx.reply(`✅ *Desconto definido com sucesso!*\n\n📉 Novo desconto: *${desconto}%*`, { parse_mode: 'Markdown' });
                break;
            case 'minimo':
                const minimo = parseFloat(message);
                if (isNaN(minimo) || minimo < 0) {
                    await ctx.reply('❌ *Valor inválido!* Digite um número positivo.', { parse_mode: 'Markdown' });
                    return;
                }
                config.compraMinima = minimo;
                await ctx.reply(`✅ *Compra mínima definida com sucesso!*\n\n🛒 Novo valor: *R$ ${formatarPrecoBR(minimo)}*`, { parse_mode: 'Markdown' });
                break;
            case 'maximo':
                const maximo = parseFloat(message);
                if (isNaN(maximo) || maximo < 0) {
                    await ctx.reply('❌ *Valor inválido!* Digite um número positivo.', { parse_mode: 'Markdown' });
                    return;
                }
                config.descontoMaximo = maximo;
                await ctx.reply(`✅ *Desconto máximo definido com sucesso!*\n\n💰 Novo limite: *R$ ${formatarPrecoBR(maximo)}*`, { parse_mode: 'Markdown' });
                break;
        }
        await mostrarMenu(ctx, userId);
        return;
    }
    
    if (message.startsWith('/')) return;
    
    // Verifica se é um link
    const isLink = message.startsWith('http://') || message.startsWith('https://');
    if (!isLink) {
        await ctx.replyWithMarkdown(
            `❌ *Envie um link de produto ou de perfil social do Mercado Livre*.\n\n` +
            `Exemplos:\n` +
            `• https://www.mercadolivre.com.br/... (produto)\n` +
            `• https://meli.la/xxxxx (perfil social)`
        );
        return;
    }
    
    // Detecta se é link de perfil social
    const isSocialProfile = message.includes('/social/') || message.includes('meli.la');
    
    let urlProduto = message; // assume que é link de produto direto
    let linkAfiliado = message; // o link que o usuário enviou será usado como link de compra final
    
    if (isSocialProfile) {
        // Extrai o link do produto da página social
        await ctx.reply('🔍 *Extraindo link do produto da página...*', { parse_mode: 'Markdown' });
        try {
            urlProduto = await extrairLinkProdutoSocial(message);
            await ctx.reply(`✅ *Link do produto encontrado!*\n\nAgora capturando os dados...`, { parse_mode: 'Markdown' });
        } catch (err) {
            await ctx.reply(`❌ *Erro ao extrair o link do produto:* ${err.message}`, { parse_mode: 'Markdown' });
            return;
        }
    }
    
    // Agora captura o produto (seja direto ou via link extraído)
    const config = userConfigs.get(userId) || CONFIG_PADRAO;
    const produto = await capturarProduto(urlProduto, config);
    
    if (!produto.success) {
        ctx.reply(`❌ *Erro ao capturar o produto:* ${produto.error}\n\nVerifique o link.`, { parse_mode: 'Markdown' });
        return;
    }
    
    // Armazena o produto e o link de afiliado para possível uso futuro (texto curto)
    userData.set(userId, { produto, linkAfiliado });
    
    // Gerar imagem e texto
    await ctx.reply('🖼️ *Gerando imagem e texto...*', { parse_mode: 'Markdown' });
    
    try {
        const imagemBuffer = await gerarImagemProduto(produto, config);
        const textoCompleto = formatarTextoCompleto(produto, linkAfiliado, config);
        
        const buttons = Markup.inlineKeyboard([
            [Markup.button.callback('📋 Copiar Texto Curto', `short_${userId}`)],
            [Markup.button.url('🔗 Comprar', linkAfiliado)]
        ]);
        
        // Envia a imagem com o texto completo como legenda e os botões inline
        await ctx.replyWithPhoto(
            { source: imagemBuffer },
            {
                caption: textoCompleto,
                parse_mode: 'Markdown',
                ...buttons
            }
        );
        
    } catch (error) {
        console.error(error);
        const texto = formatarTextoCompleto(produto, linkAfiliado, config);
        await ctx.replyWithMarkdown(texto, { disable_web_page_preview: true });
    }
});

// ===== CALLBACK TEXTO CURTO =====
bot.action(/short_(\d+)/, async (ctx) => {
    const userId = parseInt(ctx.match[1]);
    const data = userData.get(userId);
    const config = userConfigs.get(userId) || CONFIG_PADRAO;
    if (!data || !data.produto || !data.linkAfiliado) {
        await ctx.answerCbQuery('❌ Expirou, envie novamente');
        return;
    }
    const texto = formatarTextoSimples(data.produto, data.linkAfiliado, config);
    await ctx.answerCbQuery('✅ Copiado!');
    await ctx.replyWithMarkdown(`📋 *Texto curto:*\n\`\`\`\n${texto}\n\`\`\``);
});

// Iniciar
bot.launch().then(() => {
    console.log('\n🤖 ====================================');
    console.log('🤖 MERCADO LIVRE AFILIADO PRO - BOT');
    console.log('🤖 ====================================\n');
    console.log('✅ Bot iniciado com SUPORTE A LINK DE AFILIADO!\n');
    console.log('💬 Envie um link de perfil social (meli.la) OU link direto do produto.\n');
});

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));