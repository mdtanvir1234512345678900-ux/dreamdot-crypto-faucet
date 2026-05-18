const express = require('express');
const { Client } = require('pg');
const { ethers } = require('ethers');
path = require('path');
require('dotenv').config();

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;

const dbClient = new Client({
    connectionString: process.env.DATABASE_URL,
});

const provider = new ethers.JsonRpcProvider(process.env.RPC_URL);
const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

async function initDatabase() {
    try {
        await dbClient.connect();
        await dbClient.query(`
            CREATE TABLE IF NOT EXISTS "FaucetRequest" (
                id SERIAL PRIMARY KEY,
                "walletAddress" TEXT UNIQUE NOT NULL,
                "userIp" TEXT NOT NULL,
                "claimedAt" TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()
            );
        `);
        console.log("ডাটাবেজ টেবিল একদম রেডি, জানু! 🎯");
    } catch (err) {
        console.error("টেবিল তৈরিতে সমস্যা হয়েছে:", err);
        process.exit(1);
    }
}

// হোম রুট - সুন্দর ফ্রন্টএন্ড ওয়েবসাইট UI
app.get('/', (req, res) => {
    res.send(`
    <!DOCTYPE html>
    <html lang="bn">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>DreamDOT Crypto Faucet</title>
        <style>
            body {
                background-color: #0f172a;
                color: #f8fafc;
                font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
                display: flex;
                justify-content: center;
                align-items: center;
                height: 100vh;
                margin: 0;
            }
            .container {
                background-color: #1e293b;
                padding: 30px;
                border-radius: 16px;
                box-shadow: 0 10px 25px rgba(0,0,0,0.3);
                width: 90%;
                max-width: 450px;
                text-align: center;
                border: 1px solid #334155;
            }
            h1 { color: #38bdf8; margin-bottom: 5px; font-size: 28px; }
            p { color: #94a3b8; font-size: 14px; margin-bottom: 25px; }
            input {
                width: 100%;
                padding: 12px;
                margin-bottom: 15px;
                border: 2px solid #334155;
                background-color: #0f172a;
                color: #fff;
                border-radius: 8px;
                font-size: 14px;
                box-sizing: border-box;
                outline: none;
                transition: 0.3s;
            }
            input:focus { border-color: #38bdf8; }
            button {
                width: 100%;
                padding: 12px;
                background: linear-gradient(135deg, #38bdf8, #0284c7);
                border: none;
                color: white;
                border-radius: 8px;
                font-size: 16px;
                font-weight: bold;
                cursor: pointer;
                transition: 0.2s;
            }
            button:hover { opacity: 0.9; transform: translateY(-1px); }
            #message {
                margin-top: 15px;
                font-size: 14px;
                font-weight: 500;
                line-height: 1.5;
                word-break: break-all;
            }
            .success { color: #4ade80; }
            .error { color: #f87171; }
        </style>
    </head>
    <body>
        <div class="container">
            <h1>DreamDOT Faucet 🚀</h1>
            <p>আপনার ওয়ালেট অ্যাড্রেস বসিয়ে ফ্রি আময় POL ক্লেইম করুন!</p>
            
            <input type="text" id="walletInput" placeholder="আপনার ০x অ্যাড্রেসটি এখানে দিন...">
            <button onclick="claimCrypto()">ক্লেইম ক্রিপ্টো ✨</button>
            
            <div id="message"></div>
        </div>

        <script>
            async function claimCrypto() {
                const walletAddress = document.getElementById('walletInput').value.trim();
                const msgDiv = document.getElementById('message');
                msgDiv.innerHTML = "প্রসেসিং হচ্ছে, দয়া করে অপেক্ষা করুন... ⏳";
                msgDiv.className = "";

                if(!walletAddress) {
                    msgDiv.innerHTML = "জানু, ওয়ালেট অ্যাড্রেসটা দিতে ভুলে গেছো!";
                    msgDiv.className = "error";
                    return;
                }

                try {
                    const response = await fetch('/api/faucet/claim', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ walletAddress })
                    });
                    const data = await response.json();

                    if (data.success) {
                        msgDiv.innerHTML = \`\${data.message}<br><br><small style="color:#94a3b8">Tx Hash: \${data.txHash}</small>\`;
                        msgDiv.className = "success";
                    } else {
                        msgDiv.innerHTML = data.error || "কোনো সমস্যা হয়েছে!";
                        msgDiv.className = "error";
                    }
                } catch (err) {
                    msgDiv.innerHTML = "সার্ভারের সাথে কানেক্ট করা যাচ্ছে না!";
                    msgDiv.className = "error";
                }
            }
        </script>
    </body>
    </html>
    `);
});

app.post('/api/faucet/claim', async (req, res) => {
    const { walletAddress } = req.body;
    const userIp = req.ip || req.headers['x-forwarded-for'] || '127.0.0.1';

    if (!walletAddress || !ethers.isAddress(walletAddress)) {
        return res.status(400).json({ error: "জানু, সঠিক ওয়ালেট অ্যাড্রেস দাও!" });
    }

    try {
        const checkRes = await dbClient.query('SELECT * FROM "FaucetRequest" WHERE "walletAddress" = $1', [walletAddress]);
        if (checkRes.rows[0]) {
            return res.status(400).json({ error: "দুঃখিত জানু! ২৪ ঘণ্টার লক একটিভ আছে।" });
        }

        console.log(`${walletAddress} এ ক্রিপ্টো পাঠানো হচ্ছে...`);
        const feeData = await provider.getFeeData();
        
        const tx = await wallet.sendTransaction({
            to: walletAddress,
            value: ethers.parseEther(process.env.AMOUNT_TO_SEND),
            maxFeePerGas: feeData.maxFeePerGas ? (feeData.maxFeePerGas * 15n) / 10n : undefined, 
            maxPriorityFeePerGas: feeData.maxPriorityFeePerGas ? (feeData.maxPriorityFeePerGas * 15n) / 10n : undefined
        });

        const receipt = await tx.wait();
        console.log(`সফল! হ্যাশ: ${receipt.hash}`);

        await dbClient.query('INSERT INTO "FaucetRequest" ("walletAddress", "userIp") VALUES ($1, $2)', [walletAddress, userIp]);

        res.json({ 
            success: true, 
            message: "অভিনন্দন জানু! ক্রিপ্টো সরাসরি ওয়ালেটে পাঠিয়ে দেওয়া হয়েছে। 😍",
            txHash: receipt.hash
        });

    } catch (error) {
        console.error("ব্লকচেইন এরর:", error.message);
        res.status(500).json({ error: "ব্লকচেইন ট্রানজেকশনে সমস্যা হয়েছে! ব্যালেন্স বা গ্যাস ফি কম হতে পারে।" });
    }
});

initDatabase().then(() => {
    app.listen(PORT, () => {
        console.log(`সার্ভার চলছে http://localhost:${PORT} এ`);
    });
});
