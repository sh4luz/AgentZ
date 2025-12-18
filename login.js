const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
puppeteer.use(StealthPlugin());

async function loginManual() {
    console.log("🚀 Login Browser එක ඕපන් වෙනවා...");
    console.log("⚠️ Browser එක ආවම හිමින් සැරේ Log වෙන්න. හදිස්සියක් නෑ.");

    const browser = await puppeteer.launch({
        headless: false, // Browser එක පේන්න ඕන
        userDataDir: './gemini_data', // 🔥 Login Data Save වෙන තැන
        args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-blink-features=AutomationControlled',
            '--start-maximized'
        ]
    });

    const page = await browser.newPage();
    await page.setViewport({ width: 1366, height: 768 });

    // 🔥 වැදගත්ම කෑල්ල: Timeout එක අයින් කළා (Unlimited Time)
    page.setDefaultNavigationTimeout(0); 

    try {
        // Google Login Page එකට යනවා
        await page.goto('https://accounts.google.com/', { 
            waitUntil: 'domcontentloaded',
            timeout: 0 // Timeout අයින් කළා
        });

        console.log("👉 දැන් Browser එකේ Log වෙන්න.");
        console.log("👉 Log වෙලා ඉවර වුනාම, Address Bar එකේ 'gemini.google.com' ගහලා ඒක වැඩද බලන්න.");
        console.log("⏳ මම විනාඩි 5ක් බලන් ඉන්නවා...");

        // විනාඩි 5ක් (300000 ms) බලන් ඉන්නවා ඔයා ලොග් වෙනකම්
        await new Promise(r => setTimeout(r, 300000)); 

        console.log("✅ කාලය ඉවරයි. දත්ත සේව් විය. Browser එක වැසෙමින් පවතී...");
    } catch (error) {
        console.error("❌ Error:", error.message);
    } finally {
        await browser.close();
    }
}

loginManual();