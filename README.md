# Stable Vault Monitor - Mainnet Edition

## ⚠️ 중요 고지사항 (IMPORTANT DISCLAIMER)

> **이 봇 사용으로 인해 발생하는 모든 손실, 손해, 문제에 대해 개발자는 어떠한 책임도 지지 않습니다.**
> 
> **DYOR (Do Your Own Research) - 반드시 본인의 판단과 책임 하에 사용하시기 바랍니다.**
> 
> - 이 봇은 실제 자산을 다루는 메인넷 봇입니다
> - Private Key 관리는 전적으로 사용자의 책임입니다
> - 스마트 컨트랙트 위험성을 충분히 이해하고 사용하세요
> - 테스트넷에서 충분히 테스트 후 사용을 권장합니다
> - 투자 조언이 아니며, 금융 상품이 아닙니다

---

## 🚀 소개
Ethereum 메인넷에서 Stable Protocol의 새로운 Vault를 자동으로 감지하고 입금하는 모니터링 봇입니다.

## ✨ 주요 기능
- **자동 Vault 감지**: Factory Contract에서 새로운 Vault 배포 실시간 모니터링
- **스마트 검증**: Asset, Name, Symbol 3단계 검증
- **대화형 설정**: 처음 실행 시 쉬운 설정 가이드
- **설정 저장**: 한 번 설정하면 재사용 가능
- **멀티 지갑 지원**: 1-10개 지갑 동시 운영
- **안전 장치**: 최소 예비금 유지, 트랜잭션 확인

## 📋 요구사항
- [Bun](https://bun.sh) v1.0.0 이상
- Ethereum 메인넷 RPC URL (Alchemy, Infura 등)
- 입금용 지갑 Private Key
- 각 지갑에 충분한 USDT와 ETH (가스비)

## 📁 폴더 구조
```
deployment-mainnet/
├── stable-vault-monitor.ts  # 메인 봇 실행 파일
├── package.json            # 의존성 관리
├── README.md              # 사용 설명서
├── .gitignore             # Git 제외 파일
└── abi/                   # 스마트 컨트랙트 ABI
    ├── ConcreteFactory.json
    ├── ConcreteStandardVaultImpl.json
    └── ERC20.json
```

## 🛠️ 설치

### Bun 설치 (필수)
```bash
# macOS, Linux, WSL
curl -fsSL https://bun.sh/install | bash

# Windows (PowerShell 관리자 권한)
powershell -c "irm bun.sh/install.ps1 | iex"

# 또는 npm이 있다면
npm install -g bun

# 설치 확인
bun --version
```

### 방법 1: Bun으로 직접 실행
```bash
# 1. 의존성 설치
bun install

# 2. 봇 실행
bun run start
```

### 방법 2: 실행 파일 빌드 (선택사항)
```bash
# 실행 파일 생성
bun run build

# 생성된 실행 파일 직접 실행
./stable-vault-monitor
```

## 🎮 사용 방법

### 처음 실행
봇을 처음 실행하면 대화형 설정이 시작됩니다:

```bash
bun run start

# 다음 정보를 순서대로 입력:
1. Ethereum Mainnet RPC URL: https://eth-mainnet.g.alchemy.com/v2/YOUR_KEY
2. Deposit amount per wallet (USDT): 20
3. Number of deposit wallets: 3
4. Private Key (Bot1): 0x...
5. Private Key (Bot2): 0x...
6. Private Key (Bot3): 0x...
```

### 재실행
설정이 `.env.config`에 저장되어 다음 실행부터는 자동으로 로드됩니다.

## 🔍 모니터링 조건

봇은 다음 조건을 모두 만족하는 Vault만 처리합니다:

### 1. Asset 검증
- `0xdAC17F958D2ee523a2206206994597C13D831ec7` (USDT)
- `0xCAcd6fd266aF91b8AeD52aCCc382b4e165586E29` (대체 자산)

### 2. Name 검증
- "pre-deposit" 또는 "predeposit" 포함 (대소문자 무관)
- 예: "Stable USDT Pre-Deposit" ✅

### 3. Symbol 검증
- "stable" 포함 (대소문자 무관)
- 예: "ctStableUSDT" ✅

## 📊 로그 시스템

### 콘솔 출력
실시간 모니터링 상태를 컬러풀하게 표시합니다.

### 파일 로깅
모든 중요한 이벤트는 자동으로 로그 파일에 기록됩니다:
- 위치: `logs/monitor-YYYY-MM-DDTHH-MM-SS.log`
- 시작할 때마다 새로운 로그 파일 생성
- 포함 내용:
  - 봇 시작/종료 시간
  - 새 Vault 감지
  - 검증 결과
  - 입금 성공/실패
  - 트랜잭션 해시
  - 에러 메시지

### 로그 예시
```
[2024-11-05T10:30:00.123Z] [INFO] ==== STABLE VAULT MONITOR STARTED ====
[2024-11-05T10:30:01.456Z] [SUCCESS] Connected to Ethereum Mainnet
[2024-11-05T10:30:02.789Z] [SUCCESS] NEW VAULT DEPLOYED: 0x123...456
[2024-11-05T10:30:03.012Z] [SUCCESS] VALID VAULT DETECTED: 0x123...456
[2024-11-05T10:30:10.345Z] [SUCCESS] Bot1 DEPOSIT SUCCESS - Amount: 20 USDT, Vault: 0x123...456, Tx: 0xabc...def
[2024-11-05T10:30:11.678Z] [SUCCESS] Bot2 DEPOSIT SUCCESS - Amount: 20 USDT, Vault: 0x123...456, Tx: 0xghi...jkl
```

## ⚙️ 설정 파일

`.env.config` (자동 생성됨, 절대 커밋하지 마세요!)
```env
RPC_URL=https://eth-mainnet.g.alchemy.com/v2/YOUR_KEY
DEPOSIT_AMOUNT=20
WALLET_COUNT=3
BOT1_PRIVATE_KEY=0x...
BOT2_PRIVATE_KEY=0x...
BOT3_PRIVATE_KEY=0x...
```

## 🛡️ 보안 주의사항

- **Private Key 보호**: `.env.config` 파일을 절대 공유하거나 커밋하지 마세요
- **최소 잔액 유지**: 각 지갑에 최소 10 USDT 예비금 유지
- **가스비 확인**: 충분한 ETH 잔액 확인
- **RPC 제한**: 무료 RPC는 요청 제한이 있을 수 있음

## 🚨 문제 해결

### RPC 연결 실패
- RPC URL이 올바른지 확인
- API 키가 유효한지 확인
- 네트워크 연결 상태 확인

### Insufficient Balance 오류
- 지갑에 충분한 USDT가 있는지 확인
- 가스비용 ETH가 있는지 확인
- 최소 예비금(10 USDT) 고려

### Validation Failed
- Vault가 3가지 조건을 모두 만족하는지 확인
- Asset, Name, Symbol 로그 확인

## 📝 라이센스
MIT

## 🤝 지원
문의사항은 팀 채널로 연락주세요.