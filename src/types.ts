export interface LiveFxContext {
  bnbUsd: number;
  bnbNgn: number;
  userCurrency: string;
  ngnToUserRate: number;
  source?: string;
}

export type AccountRole = 'earner' | 'employer' | 'creator' | 'admin';

export interface UserProfile {
  uid: string;
  name: string;
  full_name?: string;
  business_name?: string | null;
  email: string;
  phone?: string;
  country?: string;
  currency?: string;
  referral_code?: string;
  referred_by?: string | null;
  role: AccountRole;
  account_status: 'active' | 'suspended';
  is_activated: boolean;
  activated_at?: string | null;
  email_verified?: boolean;
  wallet_address?: string | null;
  avatar_url?: string | null;
  balance: number;
  bnb_balance: number;
  pending_balance: number;
  locked_budget_balance: number;
  total_balance?: number;
  total_deposited: number;
  total_withdrawn: number;
  total_earned: number;
  total_fees_paid: number;
  is_verified: boolean;
  liveFx?: LiveFxContext | null;
  created_at?: string;
}

export interface BnbPublicConfig {
  brandName: string;
  chainId: number;
  networkName: string;
  nativeCurrency: string;
  explorerUrl: string;
  receivingWallet: string;
  walletConnectProjectId: string;
  walletConnectEnabled: boolean;
  platformFeePercent: number;
  coinCreationFeeBnb: number;
  requiredConfirmations: number;
  pancakeRouter: string;
  bnbUsd: number;
  priceSource: 'live' | 'cached' | 'unavailable';
  marketDataUnavailable?: boolean;
  telegramCommunityUrl: string;
  whatsappCommunityUrl: string;
  googleMapsApiKey?: string;
  gasEstimate: {
    gasPriceGwei: number;
    stdTransferBnb: number;
    swapEstimateBnb: number;
    deployEstimateBnb: number;
  };
}

export type LocationPermissionStatus = 'granted' | 'Permission denied' | 'pending' | 'revoked';

export type LocationVerificationStatus =
  | 'Verified GPS location'
  | 'Manually provided location'
  | 'Verification pending'
  | 'Permission denied';

export type LocationVerificationMethod = 'browser_gps' | 'manual_entry' | 'revoked' | 'pending';

export interface UserLocationPayload {
  country: string;
  country_code?: string;
  state: string;
  city: string;
  formatted_address?: string;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  permission_status: LocationPermissionStatus;
  verification_status: LocationVerificationStatus;
  verification_method: LocationVerificationMethod;
  place_id?: string | null;
  verified_at?: string | null;
  consent_granted?: boolean;
}

export interface UserLocationRecord {
  id: string;
  user_id: string;
  country: string;
  country_code?: string;
  state: string;
  city: string;
  formatted_address?: string | null;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  permission_status: string;
  verification_status: LocationVerificationStatus;
  verification_method: string;
  consent_granted: boolean;
  retention_expires_at?: string | null;
  revoked_at?: string | null;
  last_verified_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface LocationUpdateHistoryRecord {
  id: string;
  user_id: string;
  country: string;
  state: string;
  city: string;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  permission_status: string;
  verification_status: string;
  verification_method: string;
  action: string;
  created_at: string;
  updated_at: string;
}

export interface DeveloperLocationRow {
  user_id: string;
  full_name: string;
  account_type: string;
  email: string;
  country: string;
  country_code: string;
  state: string;
  city: string;
  verification_status: LocationVerificationStatus;
  permission_status: string;
  verification_method: string;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  last_location_update: string | null;
  registration_date: string;
  is_activated: boolean;
  consent_granted: boolean;
  retention_expires_at?: string | null;
}

export interface DeveloperLocationMapMarker {
  user_id: string;
  full_name: string;
  account_type: string;
  country: string;
  state: string;
  city: string;
  verification_status: LocationVerificationStatus;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  last_location_update: string;
}

export interface TradingPairItem {
  id: string;
  pair_symbol: string;
  base_symbol: string;
  quote_symbol: string;
  base_token_id?: string | null;
  quote_token_id?: string | null;
  base_contract: string;
  quote_contract: string;
  dex_name?: string;
  pair_address?: string | null;
  liquidity_bnb?: number;
  liquidity_usd?: number;
  last_price_bnb?: number;
  last_price_usd?: number;
  is_active?: number;
}

export interface PancakeLiquidityInfo {
  hasPool: boolean;
  pairAddress: string | null;
  reserveBnb: number;
  reserveTokens: number;
  liquidityUsd: number;
}

export interface TokenMarketItem {
  id: string;
  contract_address: string;
  name: string;
  symbol: string;
  decimals: number;
  logo_url?: string | null;
  description?: string | null;
  category: string;
  price_usd: number;
  price_bnb: number;
  market_cap_usd: number;
  change_24h: number;
  volume_24h_usd: number;
  is_verified: boolean;
  tradable: boolean;
  sellable: boolean;
  source?: string;
  price_available?: boolean;
  contract_verified?: boolean;
  total_supply_formatted?: string;
  tradingPairs?: TradingPairItem[];
}

export interface TokenHolding {
  id: string;
  user_id: string;
  token_id: string;
  contract_address: string;
  symbol: string;
  balance: number;
  avg_buy_price_bnb: number;
  total_cost_bnb: number;
  updated_at?: string;
}

export interface CoinCreationRecord {
  id: string;
  user_id: string;
  user_email?: string;
  name: string;
  symbol: string;
  description?: string | null;
  logo_url?: string | null;
  total_supply: string;
  decimals: number;
  token_type: 'standard' | 'mintable' | 'burnable';
  contract_address?: string | null;
  deploy_tx_hash?: string | null;
  fee_tx_hash?: string | null;
  fee_bnb: number;
  gas_estimate_bnb: number;
  deployer_address?: string | null;
  approval_status: 'pending' | 'approved' | 'rejected';
  deploy_status: 'awaiting_payment' | 'ready_to_deploy' | 'deployed';
  created_at: string;
  deployed_at?: string | null;
}

export interface WalletTransactionRecord {
  id: string;
  user_id: string;
  transaction_type: string;
  type: string;
  gross_amount: number;
  amount: number;
  platform_fee: number;
  fee_amount: number;
  net_amount: number;
  currency: string;
  tx_hash?: string | null;
  reference: string;
  status: string;
  created_at: string;
  completed_at?: string | null;
  description: string;
}

export interface TaskRecord {
  id: string;
  creator_id: string;
  creator_email?: string;
  creator_name?: string;
  title: string;
  description: string;
  category: string;
  instructions: string;
  instructions_file_url?: string | null;
  evidence_requirements: string;
  task_image_url?: string | null;
  workers_required: number;
  completed_workers: number;
  reward_ngn: number;
  reward_bnb: number;
  total_budget_ngn: number;
  total_budget_bnb: number;
  escrow_budget_bnb?: number;
  commission_bnb?: number;
  net_worker_reward_bnb?: number;
  net_worker_reward_ngn?: number;
  remaining_budget_bnb?: number;
  spent_budget_bnb?: number;
  currency: string;
  local_reward_amount?: number;
  local_budget_amount?: number;
  deadline?: string | null;
  funding_method?: string;
  funding_tx_hash?: string | null;
  funding_reference?: string;
  // Multichain crypto fields
  chain_id?: number;
  network_key?: string;
  network_name?: string;
  token_address?: string;
  token_symbol?: string;
  token_decimals?: number;
  is_testnet?: number | boolean;
  gross_reward_per_slot?: string | null;
  fee_per_slot?: string | null;
  net_reward_per_slot?: string | null;
  total_budget_crypto?: string | null;
  remaining_budget_crypto?: string | null;
  fee_percent?: number;
  funding_status?: 'unfunded' | 'pending_verification' | 'funded' | 'depleted' | 'cancelled';
  escrow_receiving_address?: string | null;
  creator_wallet_address?: string | null;
  fee_model?: 'legacy_at_funding' | 'per_approval_30pct';
  task_image_public_id?: string | null;
  instructions_public_id?: string | null;
  reference_image_url?: string | null;
  reference_image_public_id?: string | null;
  supporting_doc_url?: string | null;
  supporting_doc_public_id?: string | null;
  supporting_doc_format?: string | null;
  status: 'active' | 'draft' | 'unfunded' | 'completed' | 'paused' | 'suspended' | 'rejected';
  admin_note?: string | null;
  created_at: string;
}

export interface TaskProofRecord {
  id: string;
  task_id: string;
  submission_id: string;
  worker_id: string;
  proof_type: 'screenshot' | 'document' | 'link' | 'instruction';
  proof_url?: string | null;
  view_url?: string | null;
  public_id?: string | null;
  format?: string | null;
  bytes?: number;
  caption?: string | null;
  attempt_number?: number;
  status?: string;
  created_at: string;
}

export interface TaskSubmissionRecord {
  id: string;
  task_id: string;
  task_title?: string;
  task_category?: string;
  task_instructions?: string;
  instructions_file_url?: string | null;
  reference_image_url?: string | null;
  supporting_doc_url?: string | null;
  evidence_requirements?: string;
  task_image_url?: string | null;
  task_reward_ngn?: number;
  creator_name?: string;
  creator_email?: string;
  worker_id: string;
  worker_email?: string;
  worker_name?: string;
  proof_text?: string;
  proof_url?: string | null;
  evidence_image_url?: string | null;
  proofs?: TaskProofRecord[];
  reward_ngn: number;
  reward_bnb: number;
  commission_bnb: number;
  net_worker_bnb: number;
  chain_id?: number;
  network_name?: string;
  token_symbol?: string;
  token_address?: string;
  token_decimals?: number;
  is_testnet?: number | boolean;
  gross_reward_crypto?: string | null;
  fee_crypto?: string | null;
  net_reward_crypto?: string | null;
  earner_wallet_address?: string | null;
  resubmit_count?: number;
  payout_status?: 'none' | 'pending_payout' | 'processing' | 'paid' | 'failed';
  payout_tx_hash?: string | null;
  fee_tx_hash?: string | null;
  status: 'started' | 'pending' | 'resubmit_requested' | 'approved' | 'rejected';
  review_note?: string | null;
  started_at?: string;
  submitted_at?: string | null;
  reviewed_at?: string | null;
}

export interface TaskPaymentRecord {
  id: string;
  task_id: string;
  task_title?: string;
  submission_id: string;
  creator_id: string;
  worker_id: string;
  worker_email?: string;
  reference: string;
  gross_bnb: number;
  commission_percent: number;
  commission_bnb: number;
  net_worker_bnb: number;
  gross_ngn: number;
  commission_ngn: number;
  net_worker_ngn: number;
  chain_id?: number;
  network_key?: string;
  token_address?: string;
  token_symbol?: string;
  token_decimals?: number;
  is_testnet?: number | boolean;
  gross_amount_crypto?: string | null;
  fee_amount_crypto?: string | null;
  net_amount_crypto?: string | null;
  payout_tx_hash?: string | null;
  fee_tx_hash?: string | null;
  fee_recipient_address?: string | null;
  status: string;
  created_at: string;
}

export interface EarnerWalletRecord {
  id: string;
  user_id: string;
  chain_id: number;
  network_key: string;
  network_name: string;
  token_address: string;
  token_symbol: string;
  token_decimals: number;
  is_testnet: number;
  payout_address?: string | null;
  available_balance: string;
  available_balance_wei: string;
  pending_balance: string;
  pending_balance_wei: string;
  withdrawn_balance: string;
  withdrawn_balance_wei: string;
  total_earned: string;
  total_earned_wei: string;
  updated_at: string;
}

export interface CryptoPayoutRecord {
  id: string;
  payout_type: 'task_reward' | 'withdrawal';
  task_id?: string | null;
  task_title?: string | null;
  submission_id?: string | null;
  user_id: string;
  user_email?: string | null;
  chain_id: number;
  network_key: string;
  network_name: string;
  token_address: string;
  token_symbol: string;
  token_decimals: number;
  is_testnet: number;
  recipient_address?: string | null;
  gross_amount: string;
  fee_amount: string;
  net_amount: string;
  net_amount_wei: string;
  fee_recipient_address?: string | null;
  payout_provider?: string | null;
  thirdweb_tx_id?: string | null;
  tx_hash?: string | null;
  fee_tx_hash?: string | null;
  confirmations?: number;
  status: 'pending_payout' | 'submitted' | 'confirmed' | 'failed';
  error_message?: string | null;
  explorer_url?: string | null;
  fee_explorer_url?: string | null;
  created_at: string;
  submitted_at?: string | null;
  confirmed_at?: string | null;
}

export interface DeveloperFeeRecord {
  id: string;
  source_type: string;
  source_id: string;
  task_id?: string | null;
  submission_id?: string | null;
  chain_id: number;
  network_key: string;
  network_name: string;
  token_address: string;
  token_symbol: string;
  token_decimals: number;
  is_testnet: number;
  gross_amount: string;
  fee_percent: number;
  fee_amount: string;
  net_amount: string;
  treasury_address?: string | null;
  tx_hash?: string | null;
  status: string;
  created_at: string;
  verified_at?: string | null;
}

export interface TaskNotificationRecord {
  id: string;
  user_id: string;
  task_id?: string | null;
  submission_id?: string | null;
  type: string;
  title: string;
  message: string;
  is_read: number;
  created_at: string;
}

export interface TaskEvidenceRecord {
  id: string;
  task_id: string;
  submission_id?: string | null;
  user_id: string;
  cloudinary_public_id: string;
  asset_url: string;
  format?: string | null;
  bytes: number;
  width: number;
  height: number;
  source_mode: string;
  status: 'attached' | 'submitted' | 'approved' | 'rejected' | 'replaced';
  created_at: string;
  replaced_at?: string | null;
}

export type EnquiryStatus = 'Submitted' | 'Under review' | 'Responded' | 'Resolved';

export interface EnquiryResponseRecord {
  id: string;
  enquiry_id: string;
  responder_user_id: string;
  responder_email?: string;
  responder_role: string;
  message: string;
  status_after: EnquiryStatus;
  created_at: string;
}

export interface EnquiryRecord {
  id: string;
  user_id?: string | null;
  full_name: string;
  email: string;
  category: 'General' | 'Payment' | 'Task' | 'Account Activation' | 'Withdrawal' | 'Marketplace';
  subject: string;
  message: string;
  attachment_url?: string | null;
  attachment_public_id?: string | null;
  status: EnquiryStatus;
  responses?: EnquiryResponseRecord[];
  created_at: string;
  updated_at: string;
}

export interface VideoSellerRecord {
  id: string;
  user_id: string;
  stage_name: string;
  legal_name: string;
  email: string;
  country: string;
  currency: string;
  date_of_birth: string;
  id_document_url: string;
  selfie_verification_url: string;
  verification_status: 'pending' | 'approved' | 'rejected' | 'suspended';
  reviewer_id?: string | null;
  review_note?: string | null;
  verified_at?: string | null;
  total_earned_bnb: number;
  total_sales: number;
  created_at: string;
  updated_at: string;
}

export interface PerformerVerificationRecord {
  id: string;
  seller_id: string;
  performer_name: string;
  date_of_birth: string;
  id_type: string;
  id_document_url: string;
  verification_status: 'pending' | 'approved' | 'rejected';
  reviewed_by?: string | null;
  review_note?: string | null;
  verified_at?: string | null;
  created_at: string;
}

export interface ConsentRecord {
  id: string;
  seller_id: string;
  performer_verification_id?: string | null;
  listing_id?: string | null;
  performer_name: string;
  consent_document_url: string;
  ownership_proof_url: string;
  signed_at: string;
  rights_attested: boolean;
  status: 'pending' | 'approved' | 'rejected';
  verified_by?: string | null;
  review_note?: string | null;
  created_at: string;
}

export interface VideoListingQuote {
  ngnAmount: number;
  localCurrency: string;
  localAmount: number;
  exchangeRate: number;
  bnbAmount: number;
  networkFeeBnb: number;
  commissionPercent: number;
  developerCommissionNgn: number;
  developerCommissionBnb: number;
  sellerAllocationNgn: number;
  sellerAllocationBnb: number;
  fxSource?: string;
}

export interface VideoListingRecord {
  id: string;
  seller_id: string;
  user_id: string;
  seller_stage_name?: string;
  title: string;
  description: string;
  category: 'I LOVE SEXXX';
  subcategory: string;
  thumbnail_url?: string | null;
  duration_seconds: number;
  price_ngn: number;
  moderation_status: 'pending_review' | 'approved' | 'rejected' | 'removed';
  moderation_note?: string | null;
  is_18_plus_confirmed: boolean;
  consent_verified: boolean;
  ownership_verified: boolean;
  purchase_count: number;
  unlocked?: boolean;
  quote?: VideoListingQuote;
  created_at: string;
  updated_at: string;
  published_at?: string | null;
}

export interface VideoPurchaseRecord {
  id: string;
  listing_id: string;
  listing_title?: string;
  buyer_user_id: string;
  buyer_email?: string;
  seller_id: string;
  reference: string;
  tx_hash?: string | null;
  payment_method: string;
  buyer_currency: string;
  local_price: number;
  exchange_rate: number;
  ngn_amount: number;
  gross_bnb: number;
  commission_percent: number;
  commission_bnb: number;
  seller_net_bnb: number;
  network_fee_bnb: number;
  status: string;
  created_at: string;
}

export interface SellerPaymentRecord {
  id: string;
  seller_id: string;
  seller_user_id: string;
  listing_id: string;
  listing_title?: string;
  purchase_id: string;
  reference: string;
  gross_bnb: number;
  commission_percent: number;
  commission_bnb: number;
  net_seller_bnb: number;
  gross_ngn: number;
  net_seller_ngn: number;
  status: string;
  created_at: string;
}

export interface ContentReportRecord {
  id: string;
  listing_id: string;
  listing_title?: string;
  reporter_user_id?: string | null;
  reporter_email?: string | null;
  reason: string;
  details: string;
  status: 'open' | 'under_review' | 'action_taken' | 'dismissed';
  resolution_note?: string | null;
  reviewed_by?: string | null;
  created_at: string;
  resolved_at?: string | null;
}

export interface ModerationRecord {
  id: string;
  entity_type: string;
  entity_id: string;
  action: string;
  reason?: string | null;
  moderator_user_id: string;
  moderator_email?: string;
  previous_status?: string | null;
  next_status?: string | null;
  created_at: string;
}

export type WalletProviderMode =
  | 'metamask'
  | 'trustwallet'
  | 'coinbase'
  | 'rainbow'
  | 'binance'
  | 'okx'
  | 'walletconnect'
  | 'eip6963'
  | 'solana'
  | 'injected';

export interface DetectedWalletInfo {
  id: WalletProviderMode;
  name: string;
  detected: boolean;
  isDAppBrowser?: boolean;
  rdns?: string;
  uuid?: string;
  icon?: string;
}

export interface Web3EnvironmentInfo {
  isMobile: boolean;
  isDAppBrowser: boolean;
  activeDAppName: string | null;
  hasAnyInjected: boolean;
  hasSolanaInjected?: boolean;
  providers: DetectedWalletInfo[];
  eip6963Wallets?: Array<{ uuid: string; name: string; rdns?: string; icon?: string }>;
  deepLinks: {
    metamask: string;
    trustwallet: string;
    coinbase: string;
    rainbow: string;
    okx: string;
  };
}

export interface WalletTokenBalanceItem {
  tokenId: string;
  contractAddress: string;
  symbol: string;
  decimals: number;
  balance: number;
  bnbValue: number;
  usdValue: number;
}

export interface DiscoveredTokenResult {
  valid: boolean;
  isContract: boolean;
  contractAddress: string;
  name: string;
  symbol: string;
  decimals: number;
  totalSupplyFormatted: string;
  logoUrl?: string | null;
  hasLiquidity: boolean;
  pairAddress?: string | null;
  quoteTokenSymbol?: string;
  liquidityBnb: number;
  liquidityUsd: number;
  derivedPriceBnb: number;
  derivedPriceUsd: number;
  routingPath?: string[];
  riskFlags: string[];
  metadataSource: string;
  error?: string;
}

export interface SwapCommissionBreakdown {
  chargesCommission: boolean;
  commissionPercent: number;
  configuredCommissionPercent: number;
  grossBnb: number;
  commissionBnb: number;
  netBnb: number;
  grossUsd: number;
  commissionUsd: number;
  feeBasis: string;
  developerWallet: string;
}

export interface CommissionTransactionRecord {
  id: string;
  commission_id?: string | null;
  order_id?: string | null;
  reference: string;
  tx_hash?: string | null;
  user_id?: string | null;
  user_email?: string | null;
  developer_email: string;
  developer_wallet: string;
  source_type: string;
  commission_percent: number;
  fee_basis: string;
  gross_bnb: number;
  commission_bnb: number;
  net_bnb: number;
  gross_usd: number;
  commission_usd: number;
  status: string;
  created_at: string;
}
