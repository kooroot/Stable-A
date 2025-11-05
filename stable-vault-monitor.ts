#!/usr/bin/env bun

import { ethers, Contract, Wallet } from 'ethers';
import * as readline from 'readline';
import { promises as fs } from 'fs';
import path from 'path';

// Import ABIs
import FactoryABI from './abi/ConcreteFactory.json';
import VaultABI from './abi/ConcreteStandardVaultImpl.json';
import ERC20ABI from './abi/ERC20.json';

// Color codes for terminal output
const colors = {
    reset: '\x1b[0m',
    bright: '\x1b[1m',
    green: '\x1b[32m',
    red: '\x1b[31m',
    yellow: '\x1b[33m',
    blue: '\x1b[34m',
    cyan: '\x1b[36m',
    magenta: '\x1b[35m'
};

// Terminal interface for user input
const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

// Promisify readline question
const question = (query: string): Promise<string> => {
    return new Promise((resolve) => {
        rl.question(query, resolve);
    });
};

// Configuration interface
interface BotConfig {
    rpcUrl: string;
    depositAmount: number;
    wallets: Array<{
        privateKey: string;
        name: string;
    }>;
}

class StableVaultMonitor {
    private provider!: ethers.JsonRpcProvider;
    private factoryContract!: Contract;
    private botWallets: Map<string, { wallet: Wallet; name: string }> = new Map();
    private processedVaults: Set<string> = new Set();
    private config!: BotConfig;
    private logFilePath: string;
    
    // Constants
    private readonly FACTORY_ADDRESS = '0x09078681444583d335fa7bf3b8976c296517169f';
    private readonly VALID_ASSETS = [
        '0xdAC17F958D2ee523a2206206994597C13D831ec7', // USDT
        '0xCAcd6fd266aF91b8AeD52aCCc382b4e165586E29'  // Alternative asset
    ];
    private readonly MIN_RESERVE = 10; // Keep 10 USDT minimum reserve
    
    constructor() {
        // Create log file name with timestamp
        const timestamp = new Date().toISOString().replace(/:/g, '-').split('.')[0];
        this.logFilePath = path.join(__dirname, `logs`, `monitor-${timestamp}.log`);
        
        console.log(`${colors.bright}${colors.cyan}
╔════════════════════════════════════════════╗
║     STABLE VAULT MONITOR - MAINNET         ║
║          Auto-Deposit Bot v1.0              ║
╚════════════════════════════════════════════╝
${colors.reset}`);
    }
    
    // Logging utility - writes to file only
    private async writeLog(message: string, type: 'INFO' | 'WARN' | 'ERROR' | 'SUCCESS' = 'INFO') {
        const timestamp = new Date().toISOString();
        const logMessage = `[${timestamp}] [${type}] ${message}\n`;
        
        try {
            // Ensure log directory exists
            const logDir = path.dirname(this.logFilePath);
            await fs.mkdir(logDir, { recursive: true });
            
            // Append to log file
            await fs.appendFile(this.logFilePath, logMessage);
        } catch (err) {
            // Silently fail to avoid cluttering console
        }
    }
    
    async initialize() {
        console.log(`${colors.yellow}⚙️  Configuration Setup${colors.reset}\n`);
        await this.writeLog('Starting configuration setup', 'INFO');
        
        // Get RPC URL
        const rpcUrl = await question(`${colors.cyan}Ethereum Mainnet RPC URL: ${colors.reset}`);
        
        // Validate RPC connection
        console.log(`${colors.yellow}Testing RPC connection...${colors.reset}`);
        try {
            const testProvider = new ethers.JsonRpcProvider(rpcUrl);
            const network = await testProvider.getNetwork();
            if (network.chainId !== 1n) {
                throw new Error(`Wrong network! Expected Mainnet (1), got ${network.chainId}`);
            }
            console.log(`${colors.green}✓ Connected to Ethereum Mainnet${colors.reset}\n`);
            await this.writeLog(`Connected to Ethereum Mainnet - RPC: ${rpcUrl}`, 'SUCCESS');
        } catch (error: any) {
            console.error(`${colors.red}✗ RPC connection failed: ${error.message}${colors.reset}`);
            await this.writeLog(`RPC connection failed: ${error.message}`, 'ERROR');
            process.exit(1);
        }
        
        // Get deposit amount
        const depositAmountStr = await question(`${colors.cyan}Deposit amount per wallet (USDT): ${colors.reset}`);
        const depositAmount = parseFloat(depositAmountStr);
        
        if (isNaN(depositAmount) || depositAmount < 1 || depositAmount > 10000) {
            console.error(`${colors.red}✗ Invalid deposit amount (must be 1-10000 USDT)${colors.reset}`);
            process.exit(1);
        }
        
        // Get number of wallets
        const walletCountStr = await question(`${colors.cyan}Number of deposit wallets: ${colors.reset}`);
        const walletCount = parseInt(walletCountStr);
        
        if (isNaN(walletCount) || walletCount < 1 || walletCount > 10) {
            console.error(`${colors.red}✗ Invalid wallet count (must be 1-10)${colors.reset}`);
            process.exit(1);
        }
        
        // Get private keys
        const wallets: BotConfig['wallets'] = [];
        console.log(`\n${colors.yellow}Enter private keys (with or without 0x prefix):${colors.reset}`);
        
        for (let i = 0; i < walletCount; i++) {
            const privateKey = await question(`${colors.cyan}Private Key (Bot${i + 1}): ${colors.reset}`);
            
            // Validate and format private key
            let formattedKey = privateKey.trim();
            if (!formattedKey.startsWith('0x')) {
                formattedKey = '0x' + formattedKey;
            }
            
            // Validate private key format
            if (!/^0x[a-fA-F0-9]{64}$/.test(formattedKey)) {
                console.error(`${colors.red}✗ Invalid private key format for Bot${i + 1}${colors.reset}`);
                process.exit(1);
            }
            
            wallets.push({
                privateKey: formattedKey,
                name: `Bot${i + 1}`
            });
        }
        
        // Store configuration
        this.config = { rpcUrl, depositAmount, wallets };
        
        // Initialize provider and contracts
        this.provider = new ethers.JsonRpcProvider(rpcUrl);
        this.factoryContract = new Contract(this.FACTORY_ADDRESS, FactoryABI, this.provider);
        
        // Initialize wallets
        console.log(`\n${colors.yellow}Initializing wallets...${colors.reset}`);
        for (const walletConfig of wallets) {
            const wallet = new Wallet(walletConfig.privateKey, this.provider);
            this.botWallets.set(walletConfig.name, {
                wallet,
                name: walletConfig.name
            });
            console.log(`${colors.green}✓ ${walletConfig.name}: ${wallet.address}${colors.reset}`);
            await this.writeLog(`Initialized ${walletConfig.name}: ${wallet.address}`, 'INFO');
        }
        
        // Save config for future runs
        await this.saveConfig();
        
        console.log(`\n${colors.green}✓ Configuration complete!${colors.reset}\n`);
        console.log(`${colors.cyan}📁 Log file: ${this.logFilePath}${colors.reset}\n`);
        await this.writeLog('Configuration complete', 'SUCCESS');
    }
    
    private async saveConfig() {
        try {
            const configPath = path.join(__dirname, '.env.config');
            const configContent = `# Auto-generated configuration - DO NOT COMMIT
RPC_URL=${this.config.rpcUrl}
DEPOSIT_AMOUNT=${this.config.depositAmount}
WALLET_COUNT=${this.config.wallets.length}
${this.config.wallets.map((w, i) => `BOT${i + 1}_PRIVATE_KEY=${w.privateKey}`).join('\n')}`;
            
            await fs.writeFile(configPath, configContent);
            console.log(`${colors.cyan}ℹ Configuration saved to .env.config${colors.reset}`);
        } catch (error) {
            console.warn(`${colors.yellow}⚠ Could not save configuration${colors.reset}`);
        }
    }
    
    async loadConfig(): Promise<boolean> {
        try {
            const configPath = path.join(__dirname, '.env.config');
            const configContent = await fs.readFile(configPath, 'utf-8');
            
            const lines = configContent.split('\n');
            const config: any = {};
            
            for (const line of lines) {
                if (line.startsWith('#') || !line.includes('=')) continue;
                const [key, value] = line.split('=');
                config[key.trim()] = value.trim();
            }
            
            if (!config.RPC_URL || !config.WALLET_COUNT || !config.DEPOSIT_AMOUNT) {
                return false;
            }
            
            const wallets: BotConfig['wallets'] = [];
            const walletCount = parseInt(config.WALLET_COUNT);
            
            for (let i = 0; i < walletCount; i++) {
                const key = config[`BOT${i + 1}_PRIVATE_KEY`];
                if (!key) return false;
                wallets.push({
                    privateKey: key,
                    name: `Bot${i + 1}`
                });
            }
            
            this.config = { 
                rpcUrl: config.RPC_URL, 
                depositAmount: parseFloat(config.DEPOSIT_AMOUNT),
                wallets 
            };
            
            // Initialize with loaded config
            this.provider = new ethers.JsonRpcProvider(this.config.rpcUrl);
            this.factoryContract = new Contract(this.FACTORY_ADDRESS, FactoryABI, this.provider);
            
            for (const walletConfig of wallets) {
                const wallet = new Wallet(walletConfig.privateKey, this.provider);
                this.botWallets.set(walletConfig.name, {
                    wallet,
                    name: walletConfig.name
                });
            }
            
            console.log(`${colors.green}✓ Loaded saved configuration${colors.reset}`);
            return true;
            
        } catch (error) {
            return false;
        }
    }
    
    async start() {
        await this.writeLog('==== STABLE VAULT MONITOR STARTED ====', 'INFO');
        // Try to load saved config
        const configLoaded = await this.loadConfig();
        
        if (!configLoaded) {
            // No saved config, initialize with user input
            await this.initialize();
        } else {
            console.log(`${colors.cyan}Using saved configuration${colors.reset}`);
            const useExisting = await question(`${colors.yellow}Use existing configuration? (y/n): ${colors.reset}`);
            if (useExisting.toLowerCase() !== 'y') {
                await this.initialize();
            }
        }
        
        rl.close();
        
        console.log(`\n${colors.bright}${colors.green}🚀 Starting Vault Monitor${colors.reset}`);
        console.log(`${colors.cyan}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${colors.reset}`);
        console.log(`📍 Factory: ${this.FACTORY_ADDRESS}`);
        console.log(`💎 Monitoring for vaults with:`);
        console.log(`   • Asset: USDT or Alternative`);
        console.log(`   • Name: Contains "pre-deposit" or "predeposit"`);
        console.log(`   • Symbol: Contains "stable"`);
        console.log(`💰 Deposit Amount: ${this.config.depositAmount} USDT per bot`);
        console.log(`${colors.cyan}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${colors.reset}`);
        console.log(`\n${colors.bright}${colors.blue}[INFO]${colors.reset} Monitor started successfully`);
        console.log(`${colors.bright}${colors.blue}[INFO]${colors.reset} Watching for new deployments...\n`);
        
        try {
            // Log bot balances
            await this.logBotBalances();
            
            // Check recent blocks for missed vaults
            await this.checkRecentVaults();
            
            // Subscribe to new vault deployments
            await this.subscribeToVaultDeployments();
            
            console.log(`${colors.green}✅ Monitor is running. Press Ctrl+C to stop.${colors.reset}\n`);
        await this.writeLog('Monitor is running and watching for new vaults', 'SUCCESS');
            
        } catch (error: any) {
            console.error(`${colors.red}✗ Failed to start: ${error.message}${colors.reset}`);
            await this.writeLog(`Failed to start: ${error.message}`, 'ERROR');
            process.exit(1);
        }
    }
    
    private async subscribeToVaultDeployments() {
        console.log(`${colors.yellow}📡 Subscribing to vault deployments...${colors.reset}`);
        
        this.factoryContract.on('Deployed', async (vault: string, version: bigint, owner: string) => {
            console.log(`\n${colors.bright}${colors.magenta}🔔 NEW VAULT DEPLOYED!${colors.reset}`);
            console.log(`${colors.bright}${colors.green}   [SUCCESS]${colors.reset} New vault detected`);
            console.log(`   Vault: ${vault}`);
            console.log(`   Version: ${version}`);
            console.log(`   Owner: ${owner}`);
            
            await this.writeLog(`NEW VAULT DEPLOYED: ${vault} (version: ${version}, owner: ${owner})`, 'SUCCESS');
            await this.processVault(vault);
        });
    }
    
    private async checkRecentVaults() {
        try {
            const currentBlock = await this.provider.getBlockNumber();
            const fromBlock = currentBlock - 100; // Check last 100 blocks
            
            console.log(`${colors.yellow}🔍 Checking recent blocks ${fromBlock} to ${currentBlock}...${colors.reset}`);
            
            const filter = this.factoryContract.filters.Deployed();
            const events = await this.factoryContract.queryFilter(filter, fromBlock, currentBlock);
            
            console.log(`Found ${events.length} deployment events`);
            
            for (const event of events) {
                const eventLog = event as ethers.EventLog;
                if (eventLog.args && eventLog.args.length >= 3) {
                    const vaultAddress = eventLog.args[0];
                    if (!this.processedVaults.has(vaultAddress.toLowerCase())) {
                        console.log(`📦 Found recent vault: ${vaultAddress}`);
                        await this.writeLog(`Found recent vault: ${vaultAddress}`, 'INFO');
                        await this.processVault(vaultAddress);
                    }
                }
            }
        } catch (error: any) {
            console.error(`${colors.red}Error checking recent vaults: ${error.message}${colors.reset}`);
        }
    }
    
    private async processVault(vaultAddress: string) {
        const lowerAddress = vaultAddress.toLowerCase();
        
        if (this.processedVaults.has(lowerAddress)) {
            console.log(`⏭️  Already processed: ${vaultAddress}`);
            return;
        }
        
        this.processedVaults.add(lowerAddress);
        
        try {
            // Validate vault
            const isValid = await this.validateVault(vaultAddress);
            if (!isValid) {
                console.log(`${colors.bright}${colors.red}   [FAILED]${colors.reset} Vault validation failed ❌`);
                await this.writeLog(`Vault validation failed: ${vaultAddress}`, 'WARN');
                return;
            }
            
            console.log(`\n${colors.bright}${colors.green}🎉 VALID VAULT DETECTED! 🎉${colors.reset}`);
            console.log(`${colors.bright}${colors.green}   [SUCCESS]${colors.reset} All validation checks passed ✅`);
            await this.writeLog(`VALID VAULT DETECTED: ${vaultAddress}`, 'SUCCESS');
            
            // Get vault info
            const vault = new Contract(vaultAddress, VaultABI, this.provider);
            const [name, symbol, totalAssets] = await Promise.all([
                vault.name(),
                vault.symbol(),
                vault.totalAssets()
            ]);
            
            console.log(`${colors.cyan}Vault Information:${colors.reset}`);
            console.log(`  Address: ${vaultAddress}`);
            console.log(`  Name: ${name}`);
            console.log(`  Symbol: ${symbol}`);
            console.log(`  Total Assets: ${ethers.formatUnits(totalAssets, 6)} USDT`);
            await this.writeLog(`Vault Info - Name: ${name}, Symbol: ${symbol}, Total Assets: ${ethers.formatUnits(totalAssets, 6)} USDT`, 'INFO');
            
            // Wait for confirmations
            console.log(`\n${colors.yellow}⏳ Waiting for 1 block confirmation...${colors.reset}`);
            await this.waitForConfirmations(1);
            
            // Execute deposits
            await this.executeDeposits(vaultAddress);
            
            console.log(`\n${colors.green}✅ Vault processing complete${colors.reset}\n`);
            await this.writeLog(`Vault processing complete: ${vaultAddress}`, 'SUCCESS');
            
        } catch (error: any) {
            console.error(`${colors.red}Error processing vault: ${error.message}${colors.reset}`);
        }
    }
    
    private async validateVault(vaultAddress: string): Promise<boolean> {
        try {
            const vaultContract = new Contract(vaultAddress, VaultABI, this.provider);
            
            const [asset, name, symbol] = await Promise.all([
                vaultContract.asset(),
                vaultContract.name(),
                vaultContract.symbol()
            ]);
            
            // Check asset
            const assetLower = asset.toLowerCase();
            const isValidAsset = this.VALID_ASSETS.some(
                validAsset => validAsset.toLowerCase() === assetLower
            );
            
            if (!isValidAsset) {
                console.log(`  Invalid asset: ${asset}`);
                return false;
            }
            
            // Check name
            const nameLower = name.toLowerCase();
            const hasValidName = nameLower.includes('pre-deposit') || nameLower.includes('predeposit');
            
            if (!hasValidName) {
                console.log(`  Invalid name: ${name}`);
                return false;
            }
            
            // Check symbol
            const symbolLower = symbol.toLowerCase();
            if (!symbolLower.includes('stable')) {
                console.log(`  Invalid symbol: ${symbol}`);
                return false;
            }
            
            console.log(`${colors.green}✅ Validation passed!${colors.reset}`);
            return true;
            
        } catch (error: any) {
            console.error(`Validation error: ${error.message}`);
            return false;
        }
    }
    
    private async executeDeposits(vaultAddress: string) {
        console.log(`\n${colors.yellow}💰 Starting deposits...${colors.reset}`);
        
        const vaultContract = new Contract(vaultAddress, VaultABI, this.provider);
        const asset = await vaultContract.asset();
        
        const depositPromises = Array.from(this.botWallets.values()).map(async (botInfo) => {
            try {
                console.log(`\n${colors.cyan}${botInfo.name} processing...${colors.reset}`);
                
                const vaultWithSigner = vaultContract.connect(botInfo.wallet);
                const tokenContract = new Contract(asset, ERC20ABI, botInfo.wallet);
                
                // Check balance
                const balance = await tokenContract.balanceOf(botInfo.wallet.address);
                const decimals = await tokenContract.decimals();
                console.log(`  Balance: ${ethers.formatUnits(balance, decimals)} USDT`);
                
                const depositAmount = ethers.parseUnits(String(this.config.depositAmount), decimals);
                const minReserve = ethers.parseUnits(String(this.MIN_RESERVE), decimals);
                
                if (balance < depositAmount + minReserve) {
                    console.log(`  ${colors.bright}${colors.red}[ERROR]${colors.reset} Insufficient balance ❌`);
                    return;
                }
                
                // Check and set allowance
                const currentAllowance = await tokenContract.allowance(botInfo.wallet.address, vaultAddress);
                if (currentAllowance < depositAmount) {
                    console.log(`  Setting allowance...`);
                    const approveTx = await tokenContract.approve(vaultAddress, ethers.MaxUint256);
                    await approveTx.wait();
                    console.log(`  ${colors.bright}${colors.green}[SUCCESS]${colors.reset} Allowance set ✓`);
                }
                
                // Check max deposit
                const maxDeposit = await vaultContract.maxDeposit(botInfo.wallet.address);
                let finalAmount = depositAmount;
                if (maxDeposit < depositAmount) {
                    finalAmount = maxDeposit;
                    console.log(`  Adjusted to max: ${ethers.formatUnits(finalAmount, decimals)} USDT`);
                }
                
                // Execute deposit
                console.log(`  Depositing ${ethers.formatUnits(finalAmount, decimals)} USDT...`);
                const depositTx = await vaultWithSigner.getFunction('deposit')(finalAmount, botInfo.wallet.address);
                const receipt = await depositTx.wait();
                
                console.log(`  ${colors.bright}${colors.green}[SUCCESS]${colors.reset} Deposit successful! ✅`);
                console.log(`  Tx: ${receipt.hash}`);
                await this.writeLog(`${botInfo.name} DEPOSIT SUCCESS - Amount: ${ethers.formatUnits(finalAmount, decimals)} USDT, Vault: ${vaultAddress}, Tx: ${receipt.hash}`, 'SUCCESS');
                
            } catch (error: any) {
                console.error(`  ${colors.bright}${colors.red}[ERROR]${colors.reset} ${botInfo.name} failed: ${error.message} ❌`);
                await this.writeLog(`${botInfo.name} deposit failed for vault ${vaultAddress}: ${error.message}`, 'ERROR');
            }
        });
        
        await Promise.all(depositPromises);
        console.log(`\n${colors.green}✅ All deposits completed${colors.reset}`);
    }
    
    private async logBotBalances() {
        console.log(`${colors.cyan}Bot Balances:${colors.reset}`);
        
        for (const botInfo of this.botWallets.values()) {
            try {
                const ethBalance = await this.provider.getBalance(botInfo.wallet.address);
                console.log(`\n  ${botInfo.name}:`);
                console.log(`    Address: ${botInfo.wallet.address}`);
                console.log(`    ETH: ${ethers.formatEther(ethBalance)}`);
                
                // Check USDT balances
                for (const assetAddress of this.VALID_ASSETS) {
                    try {
                        const tokenContract = new Contract(assetAddress, ERC20ABI, this.provider);
                        const balance = await tokenContract.balanceOf(botInfo.wallet.address);
                        if (balance > 0n) {
                            const symbol = await tokenContract.symbol();
                            const decimals = await tokenContract.decimals();
                            console.log(`    ${symbol}: ${ethers.formatUnits(balance, decimals)}`);
                        }
                    } catch (err) {
                        // Skip if can't read token
                    }
                }
            } catch (error: any) {
                console.error(`  Failed to get balance for ${botInfo.name}`);
            }
        }
        console.log('');
    }
    
    private async waitForConfirmations(blocks: number) {
        return new Promise<void>((resolve) => {
            let count = 0;
            const listener = () => {
                count++;
                process.stdout.write(`\r  Block ${count}/${blocks}...`);
                if (count >= blocks) {
                    this.provider.off('block', listener);
                    console.log(`\r  ${colors.green}✓ Confirmed${colors.reset}     `);
                    resolve();
                }
            };
            this.provider.on('block', listener);
        });
    }
    
    async stop() {
        console.log(`\n${colors.yellow}Stopping monitor...${colors.reset}`);
        await this.writeLog('Monitor stopping...', 'INFO');
        await this.factoryContract.removeAllListeners();
        await this.provider.removeAllListeners();
        await this.writeLog('==== MONITOR STOPPED ====', 'INFO');
        console.log(`${colors.green}Monitor stopped${colors.reset}`);
    }
}

// Error handling
process.on('unhandledRejection', (error: any) => {
    console.error(`${colors.red}Unhandled rejection: ${error.message}${colors.reset}`);
});

process.on('uncaughtException', (error: any) => {
    console.error(`${colors.red}Fatal error: ${error.message}${colors.reset}`);
    process.exit(1);
});

// Graceful shutdown
let monitor: StableVaultMonitor | null = null;

process.on('SIGINT', async () => {
    console.log(`\n${colors.yellow}Shutting down...${colors.reset}`);
    if (monitor) {
        await monitor.stop();
    }
    process.exit(0);
});

// Start the monitor
async function main() {
    monitor = new StableVaultMonitor();
    await monitor.start();
}

main().catch((error) => {
    console.error(`${colors.red}Failed to start: ${error.message}${colors.reset}`);
    process.exit(1);
});