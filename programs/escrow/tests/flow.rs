use anchor_lang::prelude::{AccountDeserialize, Pubkey, ToAccountMetas};
use anchor_lang::InstructionData;
use escrow::{
    accounts, instruction, DisputeDecision, Escrow, EscrowError, EscrowStatus, Settlement,
    ESCROW_SEED, ID as ESCROW_ID,
};
use sha2::{Digest, Sha256};
use solana_program_test::{BanksClient, BanksClientError, ProgramTest, ProgramTestContext};
use solana_sdk::{
    instruction::{Instruction, InstructionError},
    program_pack::Pack,
    pubkey::Pubkey as SdkPubkey,
    signature::{Keypair, Signer},
    system_instruction,
    transaction::{Transaction, TransactionError},
};
use spl_associated_token_account::{
    get_associated_token_address, get_associated_token_address_with_program_id,
};
use spl_token::state::Account as TokenAccountState;
use std::sync::Once;

const AMOUNT: u64 = 1_000_000;
const DUE_AT: i64 = 2_000_000_000;
const REVIEW_SECS: i64 = 3_600;
const DISPUTE_TIMEOUT_SECS: i64 = 7_200;
const API_CONTRACT_ID: &str = "11111111-1111-4111-8111-111111111111";
const CONTRACT_ID_HEX: &str = "bd7662a5eeb41614e720d477abfcb2272e19a8a70a93b7e3bc8560d44ad326e9";

fn contract_seed(api_id: &str) -> [u8; 32] {
    let digest = Sha256::digest(api_id.as_bytes());
    let mut out = [0u8; 32];
    out.copy_from_slice(&digest);
    out
}

fn decode_hex_32(value: &str) -> [u8; 32] {
    let mut out = [0u8; 32];
    for index in 0..32 {
        out[index] = u8::from_str_radix(&value[index * 2..index * 2 + 2], 16).unwrap();
    }
    out
}

fn sdk(key: Pubkey) -> SdkPubkey {
    SdkPubkey::new_from_array(key.to_bytes())
}

fn anchor_key(key: &SdkPubkey) -> Pubkey {
    Pubkey::new_from_array(key.to_bytes())
}

/// Anchor 0.32 calls `solana-invoke`, which is only implemented for SBF.
/// `solana-program-test` 2.3.1 already installs token 3.5.0, token-2022 8.0.0
/// and the associated-token program. Registering native processors replaces
/// those binaries and makes SPL instructions fail with `InvalidInstructionData`.
fn program_test() -> ProgramTest {
    let mut test = ProgramTest::default();
    test.prefer_bpf(true);
    test.set_compute_max_units(1_400_000);
    let elf_path =
        std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../target/deploy/escrow.so");
    assert!(
        elf_path.is_file(),
        "missing {}. Build it with `anchor-1.2.1 build --ignore-keys` so the declared program id is preserved",
        elf_path.display()
    );
    static SET_PROGRAM_PATH: Once = Once::new();
    SET_PROGRAM_PATH.call_once(|| {
        std::env::set_var(
            "BPF_OUT_DIR",
            elf_path.parent().expect("ELF path has a parent"),
        );
    });
    test.add_program("escrow", sdk(ESCROW_ID), None);
    test
}

async fn start() -> ProgramTestContext {
    program_test().start_with_context().await
}

fn escrow_pda(contract_id: &[u8; 32]) -> (Pubkey, u8) {
    Pubkey::find_program_address(&[ESCROW_SEED, contract_id], &ESCROW_ID)
}

async fn send(
    context: &mut ProgramTestContext,
    instructions: &[Instruction],
    signers: &[&Keypair],
) -> Result<(), BanksClientError> {
    context.get_new_latest_blockhash().await.unwrap();
    let mut tx = Transaction::new_with_payer(instructions, Some(&context.payer.pubkey()));
    let mut all: Vec<&Keypair> = vec![&context.payer];
    all.extend_from_slice(signers);
    tx.sign(&all, context.last_blockhash);
    context.banks_client.process_transaction(tx).await
}

fn anchor_error(result: Result<(), BanksClientError>) -> u32 {
    let err = result.expect_err("the transaction should fail");
    let BanksClientError::TransactionError(TransactionError::InstructionError(
        _,
        InstructionError::Custom(code),
    )) = err
    else {
        panic!("unexpected error: {err:?}");
    };
    let expected_floor = 6000u32;
    assert!(
        code >= expected_floor,
        "error {code} is not an Anchor error"
    );
    code
}

fn code_of(error: EscrowError) -> u32 {
    let anchor_error: anchor_lang::error::Error = error.into();
    match anchor_lang::prelude::ProgramError::from(anchor_error) {
        anchor_lang::prelude::ProgramError::Custom(code) => code,
        other => panic!("unexpected program error: {other:?}"),
    }
}

async fn balance(banks: &mut BanksClient, account: SdkPubkey) -> u64 {
    let account = banks
        .get_account(account)
        .await
        .unwrap()
        .expect("token account");
    TokenAccountState::unpack(&account.data).unwrap().amount
}

async fn load_escrow(banks: &mut BanksClient, address: Pubkey) -> Escrow {
    let account = banks
        .get_account(sdk(address))
        .await
        .unwrap()
        .expect("escrow account");
    let mut data: &[u8] = &account.data;
    Escrow::try_deserialize(&mut data).unwrap()
}

async fn fund(context: &mut ProgramTestContext, recipient: &Keypair, lamports: u64) {
    send(
        context,
        &[system_instruction::transfer(
            &context.payer.pubkey(),
            &recipient.pubkey(),
            lamports,
        )],
        &[],
    )
    .await
    .unwrap();
}

async fn create_mint(
    context: &mut ProgramTestContext,
    authority: &Keypair,
    freeze: Option<&Keypair>,
    decimals: u8,
) -> Keypair {
    let mint = Keypair::new();
    let rent = context.banks_client.get_rent().await.unwrap();
    let space = spl_token::state::Mint::LEN;
    let freeze_key = freeze.map(|k| k.pubkey());
    send(
        context,
        &[
            system_instruction::create_account(
                &context.payer.pubkey(),
                &mint.pubkey(),
                rent.minimum_balance(space),
                space as u64,
                &spl_token::id(),
            ),
            spl_token::instruction::initialize_mint2(
                &spl_token::id(),
                &mint.pubkey(),
                &authority.pubkey(),
                freeze_key.as_ref(),
                decimals,
            )
            .unwrap(),
        ],
        &[&mint],
    )
    .await
    .unwrap();
    mint
}

async fn create_ata(
    context: &mut ProgramTestContext,
    owner: &SdkPubkey,
    mint: &SdkPubkey,
) -> SdkPubkey {
    send(
        context,
        &[
            spl_associated_token_account::instruction::create_associated_token_account(
                &context.payer.pubkey(),
                owner,
                mint,
                &spl_token::id(),
            ),
        ],
        &[],
    )
    .await
    .unwrap();
    get_associated_token_address(owner, mint)
}

async fn mint_to(
    context: &mut ProgramTestContext,
    mint: &SdkPubkey,
    destination: &SdkPubkey,
    authority: &Keypair,
    amount: u64,
) {
    send(
        context,
        &[spl_token::instruction::mint_to(
            &spl_token::id(),
            mint,
            destination,
            &authority.pubkey(),
            &[],
            amount,
        )
        .unwrap()],
        &[authority],
    )
    .await
    .unwrap();
}

struct Parties {
    buyer: Keypair,
    seller: Keypair,
    arbitrator: Keypair,
    mint_authority: Keypair,
    mint: Keypair,
    buyer_ata: SdkPubkey,
    seller_ata: SdkPubkey,
    contract_id: [u8; 32],
    escrow: Pubkey,
}

async fn accepted_parties(context: &mut ProgramTestContext, api_id: &str, extra: u64) -> Parties {
    let buyer = Keypair::new();
    let seller = Keypair::new();
    let arbitrator = Keypair::new();
    let mint_authority = Keypair::new();
    fund(context, &buyer, 2_000_000_000).await;
    fund(context, &seller, 1_000_000_000).await;
    let mint = create_mint(context, &mint_authority, None, 6).await;
    let buyer_ata = create_ata(context, &buyer.pubkey(), &mint.pubkey()).await;
    let seller_ata = create_ata(context, &seller.pubkey(), &mint.pubkey()).await;
    mint_to(
        context,
        &mint.pubkey(),
        &buyer_ata,
        &mint_authority,
        AMOUNT + extra,
    )
    .await;
    let contract_id = contract_seed(api_id);
    let (escrow, _) = escrow_pda(&contract_id);
    let parties = Parties {
        buyer,
        seller,
        arbitrator,
        mint_authority,
        mint,
        buyer_ata,
        seller_ata,
        contract_id,
        escrow,
    };
    initialize(context, &parties, AMOUNT).await.unwrap();
    parties
}

async fn funded_parties(context: &mut ProgramTestContext, api_id: &str, extra: u64) -> Parties {
    let parties = accepted_parties(context, api_id, extra).await;
    deposit(context, &parties).await.unwrap();
    parties
}

fn initialize_ix(parties: &Parties, amount: u64) -> Instruction {
    let accounts = accounts::Initialize {
        escrow: parties.escrow,
        mint: anchor_key(&parties.mint.pubkey()),
        vault: anchor_key(&get_associated_token_address(
            &sdk(parties.escrow),
            &parties.mint.pubkey(),
        )),
        depositor: anchor_key(&parties.buyer.pubkey()),
        beneficiary: anchor_key(&parties.seller.pubkey()),
        arbitrator: anchor_key(&parties.arbitrator.pubkey()),
        token_program: anchor_key(&spl_token::id()),
        associated_token_program: anchor_key(&spl_associated_token_account::id()),
        system_program: anchor_key(&solana_sdk::system_program::id()),
    };
    Instruction {
        program_id: sdk(ESCROW_ID),
        accounts: accounts.to_account_metas(None),
        data: instruction::Initialize {
            contract_id: parties.contract_id,
            amount_minor: amount,
            due_at: DUE_AT,
            review_period_secs: REVIEW_SECS,
            dispute_timeout_secs: DISPUTE_TIMEOUT_SECS,
        }
        .data(),
    }
}

async fn initialize(
    context: &mut ProgramTestContext,
    parties: &Parties,
    amount: u64,
) -> Result<(), BanksClientError> {
    send(
        context,
        &[initialize_ix(parties, amount)],
        &[&parties.buyer],
    )
    .await
}

fn deposit_ix(parties: &Parties) -> Instruction {
    let accounts = accounts::Deposit {
        escrow: parties.escrow,
        mint: anchor_key(&parties.mint.pubkey()),
        depositor_token: anchor_key(&parties.buyer_ata),
        vault: anchor_key(&get_associated_token_address(
            &sdk(parties.escrow),
            &parties.mint.pubkey(),
        )),
        depositor: anchor_key(&parties.buyer.pubkey()),
        token_program: anchor_key(&spl_token::id()),
    };
    Instruction {
        program_id: sdk(ESCROW_ID),
        accounts: accounts.to_account_metas(None),
        data: instruction::Deposit {}.data(),
    }
}

async fn deposit(
    context: &mut ProgramTestContext,
    parties: &Parties,
) -> Result<(), BanksClientError> {
    send(context, &[deposit_ix(parties)], &[&parties.buyer]).await
}

fn party_ix(escrow_address: Pubkey, authority: &Keypair, data: Vec<u8>) -> Instruction {
    Instruction {
        program_id: sdk(ESCROW_ID),
        accounts: accounts::PartyAction {
            escrow: escrow_address,
            authority: anchor_key(&authority.pubkey()),
        }
        .to_account_metas(None),
        data,
    }
}

fn release_ix(parties: &Parties, authority: &Keypair, destination: &SdkPubkey) -> Instruction {
    Instruction {
        program_id: sdk(ESCROW_ID),
        accounts: accounts::Release {
            escrow: parties.escrow,
            mint: anchor_key(&parties.mint.pubkey()),
            vault: anchor_key(&get_associated_token_address(
                &sdk(parties.escrow),
                &parties.mint.pubkey(),
            )),
            seller_ata: anchor_key(destination),
            authority: anchor_key(&authority.pubkey()),
            token_program: anchor_key(&spl_token::id()),
        }
        .to_account_metas(None),
        data: instruction::Release {}.data(),
    }
}

fn claim_ix(parties: &Parties, claimant: &Keypair, destination: &SdkPubkey) -> Instruction {
    Instruction {
        program_id: sdk(ESCROW_ID),
        accounts: accounts::Claim {
            escrow: parties.escrow,
            mint: anchor_key(&parties.mint.pubkey()),
            vault: anchor_key(&get_associated_token_address(
                &sdk(parties.escrow),
                &parties.mint.pubkey(),
            )),
            destination: anchor_key(destination),
            claimant: anchor_key(&claimant.pubkey()),
            token_program: anchor_key(&spl_token::id()),
        }
        .to_account_metas(None),
        data: instruction::Claim {}.data(),
    }
}

fn decide_ix(
    parties: &Parties,
    arbitrator: &Keypair,
    decision: DisputeDecision,
    buyer_amount: u64,
    seller_amount: u64,
) -> Instruction {
    Instruction {
        program_id: sdk(ESCROW_ID),
        accounts: accounts::Decide {
            escrow: parties.escrow,
            vault: anchor_key(&get_associated_token_address(
                &sdk(parties.escrow),
                &parties.mint.pubkey(),
            )),
            mint: anchor_key(&parties.mint.pubkey()),
            arbitrator: anchor_key(&arbitrator.pubkey()),
            token_program: anchor_key(&spl_token::id()),
        }
        .to_account_metas(None),
        data: instruction::Decide {
            decision,
            buyer_amount,
            seller_amount,
        }
        .data(),
    }
}

#[tokio::test]
async fn contract_id_vector_and_roles() {
    let seed = contract_seed(API_CONTRACT_ID);
    assert_eq!(seed, decode_hex_32(CONTRACT_ID_HEX));
    let (pda, bump) = escrow_pda(&seed);
    assert_eq!(
        pda.to_string(),
        "aMzeFug91Bmydwzhh6h7QcL2bhTVzmmj9Ki2s5N7XN7"
    );
    assert_eq!(bump, 255);

    let mut context = start().await;
    let buyer = Keypair::new();
    let seller = Keypair::new();
    let arbitrator = Keypair::new();
    let mint_authority = Keypair::new();
    fund(&mut context, &buyer, 2_000_000_000).await;
    let mint = create_mint(&mut context, &mint_authority, None, 6).await;
    let contract_id = contract_seed("22222222-2222-4222-8222-222222222222");
    let (escrow_address, _) = escrow_pda(&contract_id);
    let mut parties = Parties {
        buyer,
        seller,
        arbitrator,
        mint_authority,
        mint,
        buyer_ata: SdkPubkey::new_unique(),
        seller_ata: SdkPubkey::new_unique(),
        contract_id,
        escrow: escrow_address,
    };
    parties.seller = Keypair::from_bytes(&parties.buyer.to_bytes()).unwrap();
    assert_eq!(
        anchor_error(initialize(&mut context, &parties, AMOUNT).await),
        code_of(EscrowError::PartiesMustDiffer)
    );

    parties.seller = Keypair::new();
    parties.arbitrator = Keypair::from_bytes(&parties.buyer.to_bytes()).unwrap();
    assert_eq!(
        anchor_error(initialize(&mut context, &parties, AMOUNT).await),
        code_of(EscrowError::ArbitratorIsParty)
    );

    parties.arbitrator = Keypair::new();
    initialize(&mut context, &parties, AMOUNT).await.unwrap();
    let stored = load_escrow(&mut context.banks_client, parties.escrow).await;
    assert_eq!(stored.status, EscrowStatus::Accepted);
    assert_eq!(stored.contract_id, parties.contract_id);
    assert_eq!(stored.depositor, anchor_key(&parties.buyer.pubkey()));
    assert_eq!(stored.bump, bump_of(&parties.contract_id));
    context.get_new_latest_blockhash().await.unwrap();
    assert!(initialize(&mut context, &parties, AMOUNT).await.is_err());
}

fn bump_of(contract_id: &[u8; 32]) -> u8 {
    escrow_pda(contract_id).1
}

#[tokio::test]
async fn deposit_checks_mint_owner_amount_and_replay() {
    let mut context = start().await;
    let api_id = "33333333-3333-4333-8333-333333333333";
    let parties = funded_parties(&mut context, api_id, 25).await;
    let vault = get_associated_token_address(&sdk(parties.escrow), &parties.mint.pubkey());
    assert_eq!(balance(&mut context.banks_client, vault).await, AMOUNT);
    assert_eq!(
        balance(&mut context.banks_client, parties.buyer_ata).await,
        25
    );
    let stored = load_escrow(&mut context.banks_client, parties.escrow).await;
    assert_eq!(stored.status, EscrowStatus::Funded);
    assert_eq!(
        anchor_error(deposit(&mut context, &parties).await),
        code_of(EscrowError::InvalidState)
    );

    let stranger = Keypair::new();
    fund(&mut context, &stranger, 1_000_000_000).await;
    let stranger_ata = create_ata(&mut context, &stranger.pubkey(), &parties.mint.pubkey()).await;
    mint_to(
        &mut context,
        &parties.mint.pubkey(),
        &stranger_ata,
        &parties.mint_authority,
        AMOUNT,
    )
    .await;
    let mut wrong_owner = deposit_ix(&parties);
    wrong_owner.accounts[2].pubkey = stranger_ata;
    assert!(send(&mut context, &[wrong_owner], &[&parties.buyer])
        .await
        .is_err());

    let other_mint = create_mint(&mut context, &parties.mint_authority, None, 6).await;
    let other_ata = create_ata(&mut context, &parties.buyer.pubkey(), &other_mint.pubkey()).await;
    mint_to(
        &mut context,
        &other_mint.pubkey(),
        &other_ata,
        &parties.mint_authority,
        AMOUNT,
    )
    .await;
    let mut wrong_mint = deposit_ix(&parties);
    wrong_mint.accounts[1].pubkey = other_mint.pubkey();
    wrong_mint.accounts[2].pubkey = other_ata;
    assert!(send(&mut context, &[wrong_mint], &[&parties.buyer])
        .await
        .is_err());

    let mut wrong_program = deposit_ix(&parties);
    wrong_program.accounts[5].pubkey = spl_token_2022::id();
    assert!(send(&mut context, &[wrong_program], &[&parties.buyer])
        .await
        .is_err());
}

#[tokio::test]
async fn seller_cannot_release_before_buyer_confirmation() {
    let mut context = start().await;
    let parties = funded_parties(&mut context, "44444444-4444-4444-8444-444444444444", 0).await;
    assert_eq!(
        anchor_error(
            send(
                &mut context,
                &[party_ix(
                    parties.escrow,
                    &parties.buyer,
                    instruction::Deliver {}.data(),
                )],
                &[&parties.buyer],
            )
            .await
        ),
        code_of(EscrowError::Unauthorized)
    );
    send(
        &mut context,
        &[party_ix(
            parties.escrow,
            &parties.seller,
            instruction::Deliver {}.data(),
        )],
        &[&parties.seller],
    )
    .await
    .unwrap();
    assert_eq!(
        load_escrow(&mut context.banks_client, parties.escrow)
            .await
            .status,
        EscrowStatus::Delivered
    );
    assert_eq!(
        anchor_error(
            send(
                &mut context,
                &[release_ix(&parties, &parties.seller, &parties.seller_ata)],
                &[&parties.seller],
            )
            .await
        ),
        code_of(EscrowError::InvalidState)
    );
    assert_eq!(
        anchor_error(
            send(
                &mut context,
                &[party_ix(
                    parties.escrow,
                    &parties.seller,
                    instruction::ConfirmReceipt {}.data(),
                )],
                &[&parties.seller],
            )
            .await
        ),
        code_of(EscrowError::Unauthorized)
    );
    send(
        &mut context,
        &[party_ix(
            parties.escrow,
            &parties.buyer,
            instruction::ConfirmReceipt {}.data(),
        )],
        &[&parties.buyer],
    )
    .await
    .unwrap();

    assert!(send(
        &mut context,
        &[release_ix(&parties, &parties.buyer, &parties.buyer_ata)],
        &[&parties.buyer],
    )
    .await
    .is_err());
    assert_eq!(
        anchor_error(
            send(
                &mut context,
                &[cancel_ix(&parties, &parties.buyer_ata)],
                &[&parties.buyer, &parties.seller],
            )
            .await
        ),
        code_of(EscrowError::InvalidState)
    );

    send(
        &mut context,
        &[release_ix(&parties, &parties.seller, &parties.seller_ata)],
        &[&parties.seller],
    )
    .await
    .unwrap();
    assert_eq!(
        balance(&mut context.banks_client, parties.seller_ata).await,
        AMOUNT
    );
    assert_eq!(
        balance(
            &mut context.banks_client,
            get_associated_token_address(&sdk(parties.escrow), &parties.mint.pubkey())
        )
        .await,
        0
    );
    let stored = load_escrow(&mut context.banks_client, parties.escrow).await;
    assert_eq!(stored.status, EscrowStatus::Settled);
    assert_eq!(stored.settlement, Settlement::BuyerConfirmed);
    assert_eq!(
        anchor_error(
            send(
                &mut context,
                &[release_ix(&parties, &parties.seller, &parties.seller_ata)],
                &[&parties.seller],
            )
            .await
        ),
        code_of(EscrowError::InvalidState)
    );

    send(
        &mut context,
        &[Instruction {
            program_id: sdk(ESCROW_ID),
            accounts: accounts::CloseEscrow {
                escrow: parties.escrow,
                mint: anchor_key(&parties.mint.pubkey()),
                vault: anchor_key(&get_associated_token_address(
                    &sdk(parties.escrow),
                    &parties.mint.pubkey(),
                )),
                depositor: anchor_key(&parties.buyer.pubkey()),
                token_program: anchor_key(&spl_token::id()),
            }
            .to_account_metas(None),
            data: instruction::CloseEscrow {}.data(),
        }],
        &[&parties.buyer],
    )
    .await
    .unwrap();
    assert!(context
        .banks_client
        .get_account(sdk(parties.escrow))
        .await
        .unwrap()
        .is_none());
}

#[tokio::test]
async fn dispute_cannot_be_opened_after_receipt_confirmation() {
    let mut context = start().await;
    let parties = funded_parties(&mut context, "44444444-4444-4444-8444-444444444445", 0).await;

    send(
        &mut context,
        &[party_ix(
            parties.escrow,
            &parties.seller,
            instruction::Deliver {}.data(),
        )],
        &[&parties.seller],
    )
    .await
    .unwrap();
    send(
        &mut context,
        &[party_ix(
            parties.escrow,
            &parties.buyer,
            instruction::ConfirmReceipt {}.data(),
        )],
        &[&parties.buyer],
    )
    .await
    .unwrap();

    assert_eq!(
        load_escrow(&mut context.banks_client, parties.escrow)
            .await
            .status,
        EscrowStatus::Confirmed
    );
    assert_eq!(
        anchor_error(
            send(
                &mut context,
                &[party_ix(
                    parties.escrow,
                    &parties.buyer,
                    instruction::OpenDispute {}.data(),
                )],
                &[&parties.buyer],
            )
            .await
        ),
        code_of(EscrowError::InvalidState)
    );
    assert_eq!(
        load_escrow(&mut context.banks_client, parties.escrow)
            .await
            .status,
        EscrowStatus::Confirmed
    );

    send(
        &mut context,
        &[release_ix(
            &parties,
            &parties.seller,
            &parties.seller_ata,
        )],
        &[&parties.seller],
    )
    .await
    .unwrap();
    assert_eq!(
        load_escrow(&mut context.banks_client, parties.escrow)
            .await
            .status,
        EscrowStatus::Settled
    );
}

#[tokio::test]
async fn dispute_freezes_funds_until_arbitrator_refund() {
    let mut context = start().await;
    let parties = funded_parties(&mut context, "55555555-5555-4555-8555-555555555555", 0).await;
    send(
        &mut context,
        &[party_ix(
            parties.escrow,
            &parties.seller,
            instruction::Deliver {}.data(),
        )],
        &[&parties.seller],
    )
    .await
    .unwrap();
    assert_eq!(
        anchor_error(
            send(
                &mut context,
                &[party_ix(
                    parties.escrow,
                    &parties.arbitrator,
                    instruction::OpenDispute {}.data(),
                )],
                &[&parties.arbitrator],
            )
            .await
        ),
        code_of(EscrowError::Unauthorized)
    );
    send(
        &mut context,
        &[party_ix(
            parties.escrow,
            &parties.buyer,
            instruction::OpenDispute {}.data(),
        )],
        &[&parties.buyer],
    )
    .await
    .unwrap();
    assert_eq!(
        load_escrow(&mut context.banks_client, parties.escrow)
            .await
            .status,
        EscrowStatus::Disputed
    );
    assert_eq!(
        anchor_error(
            send(
                &mut context,
                &[release_ix(&parties, &parties.seller, &parties.seller_ata)],
                &[&parties.seller],
            )
            .await
        ),
        code_of(EscrowError::InvalidState)
    );
    assert_eq!(
        anchor_error(
            send(
                &mut context,
                &[claim_ix(&parties, &parties.buyer, &parties.buyer_ata)],
                &[&parties.buyer],
            )
            .await
        ),
        code_of(EscrowError::InvalidState)
    );
    let intruder = Keypair::new();
    assert_eq!(
        anchor_error(
            send(
                &mut context,
                &[decide_ix(
                    &parties,
                    &intruder,
                    DisputeDecision::Refund,
                    AMOUNT,
                    0
                )],
                &[&intruder],
            )
            .await
        ),
        code_of(EscrowError::Unauthorized)
    );
    send(
        &mut context,
        &[decide_ix(
            &parties,
            &parties.arbitrator,
            DisputeDecision::Refund,
            AMOUNT,
            0,
        )],
        &[&parties.arbitrator],
    )
    .await
    .unwrap();
    let decided = load_escrow(&mut context.banks_client, parties.escrow).await;
    assert_eq!(decided.status, EscrowStatus::AwaitingClaims);
    assert_eq!(decided.settlement, Settlement::ArbitratorRefund);
    assert_eq!(decided.buyer_allocation, AMOUNT);
    assert_eq!(
        balance(
            &mut context.banks_client,
            get_associated_token_address(&sdk(parties.escrow), &parties.mint.pubkey())
        )
        .await,
        AMOUNT,
        "decide must not transfer"
    );
    assert_eq!(
        anchor_error(
            send(
                &mut context,
                &[decide_ix(
                    &parties,
                    &parties.arbitrator,
                    DisputeDecision::Release,
                    0,
                    AMOUNT
                )],
                &[&parties.arbitrator],
            )
            .await
        ),
        code_of(EscrowError::InvalidState)
    );
    assert_eq!(
        anchor_error(
            send(
                &mut context,
                &[claim_ix(&parties, &parties.seller, &parties.seller_ata)],
                &[&parties.seller],
            )
            .await
        ),
        code_of(EscrowError::NothingToClaim)
    );
    send(
        &mut context,
        &[claim_ix(&parties, &parties.buyer, &parties.buyer_ata)],
        &[&parties.buyer],
    )
    .await
    .unwrap();
    assert_eq!(
        balance(&mut context.banks_client, parties.buyer_ata).await,
        AMOUNT
    );
    assert_eq!(
        load_escrow(&mut context.banks_client, parties.escrow)
            .await
            .status,
        EscrowStatus::Settled
    );
    assert_eq!(
        anchor_error(
            send(
                &mut context,
                &[claim_ix(&parties, &parties.buyer, &parties.buyer_ata)],
                &[&parties.buyer],
            )
            .await
        ),
        code_of(EscrowError::InvalidState)
    );
}

#[tokio::test]
async fn partial_decision_pays_each_party_once_and_keeps_the_rest() {
    let mut context = start().await;
    let parties = funded_parties(&mut context, "66666666-6666-4666-8666-666666666666", 0).await;
    send(
        &mut context,
        &[party_ix(
            parties.escrow,
            &parties.seller,
            instruction::OpenDispute {}.data(),
        )],
        &[&parties.seller],
    )
    .await
    .unwrap();
    assert_eq!(
        anchor_error(
            send(
                &mut context,
                &[decide_ix(
                    &parties,
                    &parties.arbitrator,
                    DisputeDecision::Partial,
                    400_000,
                    500_000
                )],
                &[&parties.arbitrator],
            )
            .await
        ),
        code_of(EscrowError::AmountMismatch)
    );
    assert_eq!(
        anchor_error(
            send(
                &mut context,
                &[decide_ix(
                    &parties,
                    &parties.arbitrator,
                    DisputeDecision::Partial,
                    0,
                    AMOUNT
                )],
                &[&parties.arbitrator],
            )
            .await
        ),
        code_of(EscrowError::PartialRequiresBoth)
    );
    send(
        &mut context,
        &[decide_ix(
            &parties,
            &parties.arbitrator,
            DisputeDecision::Partial,
            400_000,
            600_000,
        )],
        &[&parties.arbitrator],
    )
    .await
    .unwrap();
    assert!(send(
        &mut context,
        &[claim_ix(&parties, &parties.buyer, &parties.seller_ata)],
        &[&parties.buyer],
    )
    .await
    .is_err());
    send(
        &mut context,
        &[claim_ix(&parties, &parties.buyer, &parties.buyer_ata)],
        &[&parties.buyer],
    )
    .await
    .unwrap();
    let midway = load_escrow(&mut context.banks_client, parties.escrow).await;
    assert_eq!(midway.status, EscrowStatus::PartiallySettled);
    assert_eq!(midway.buyer_claimed, true);
    assert_eq!(midway.seller_claimed, false);
    assert_eq!(
        balance(
            &mut context.banks_client,
            get_associated_token_address(&sdk(parties.escrow), &parties.mint.pubkey())
        )
        .await,
        600_000
    );
    assert_eq!(
        anchor_error(
            send(
                &mut context,
                &[claim_ix(&parties, &parties.buyer, &parties.buyer_ata)],
                &[&parties.buyer],
            )
            .await
        ),
        code_of(EscrowError::AlreadyClaimed)
    );
    assert_eq!(
        anchor_error(
            send(
                &mut context,
                &[Instruction {
                    program_id: sdk(ESCROW_ID),
                    accounts: accounts::CloseEscrow {
                        escrow: parties.escrow,
                        mint: anchor_key(&parties.mint.pubkey()),
                        vault: anchor_key(&get_associated_token_address(
                            &sdk(parties.escrow),
                            &parties.mint.pubkey(),
                        )),
                        depositor: anchor_key(&parties.buyer.pubkey()),
                        token_program: anchor_key(&spl_token::id()),
                    }
                    .to_account_metas(None),
                    data: instruction::CloseEscrow {}.data(),
                }],
                &[&parties.buyer],
            )
            .await
        ),
        code_of(EscrowError::InvalidState)
    );
    send(
        &mut context,
        &[claim_ix(&parties, &parties.seller, &parties.seller_ata)],
        &[&parties.seller],
    )
    .await
    .unwrap();
    assert_eq!(
        balance(&mut context.banks_client, parties.seller_ata).await,
        600_000
    );
    assert_eq!(
        balance(&mut context.banks_client, parties.buyer_ata).await,
        400_000
    );
    assert_eq!(
        load_escrow(&mut context.banks_client, parties.escrow)
            .await
            .status,
        EscrowStatus::Settled
    );
}

#[tokio::test]
async fn dangerous_mints_are_rejected() {
    let mut context = start().await;
    let buyer = Keypair::new();
    let seller = Keypair::new();
    let arbitrator = Keypair::new();
    let authority = Keypair::new();
    fund(&mut context, &buyer, 2_000_000_000).await;
    let freeze = Keypair::new();
    let mint = create_mint(&mut context, &authority, Some(&freeze), 6).await;
    let contract_id = contract_seed("77777777-7777-4777-8777-777777777777");
    let parties = Parties {
        buyer,
        seller,
        arbitrator,
        mint_authority: authority,
        mint,
        buyer_ata: SdkPubkey::new_unique(),
        seller_ata: SdkPubkey::new_unique(),
        contract_id,
        escrow: escrow_pda(&contract_id).0,
    };
    assert_eq!(
        anchor_error(initialize(&mut context, &parties, AMOUNT).await),
        code_of(EscrowError::MintFreezeable)
    );

    assert_eq!(
        anchor_error(
            init_extension_mint(&mut context, &parties, ExtensionKind::PermanentDelegate).await
        ),
        code_of(EscrowError::PermanentDelegateMint)
    );
    assert_eq!(
        anchor_error(init_extension_mint(&mut context, &parties, ExtensionKind::TransferFee).await),
        code_of(EscrowError::TransferFeeMint)
    );
    assert_eq!(
        anchor_error(
            init_extension_mint(&mut context, &parties, ExtensionKind::MetadataPointer).await
        ),
        code_of(EscrowError::UnsafeMintExtension)
    );
}

enum ExtensionKind {
    PermanentDelegate,
    TransferFee,
    MetadataPointer,
}

async fn init_extension_mint(
    context: &mut ProgramTestContext,
    template: &Parties,
    kind: ExtensionKind,
) -> Result<(), BanksClientError> {
    let mint = Keypair::new();
    let rent = context.banks_client.get_rent().await.unwrap();
    let extension = match kind {
        ExtensionKind::PermanentDelegate => {
            spl_token_2022::extension::ExtensionType::PermanentDelegate
        }
        ExtensionKind::TransferFee => spl_token_2022::extension::ExtensionType::TransferFeeConfig,
        ExtensionKind::MetadataPointer => spl_token_2022::extension::ExtensionType::MetadataPointer,
    };
    let space = spl_token_2022::extension::ExtensionType::try_calculate_account_len::<
        spl_token_2022::state::Mint,
    >(&[extension])
    .unwrap();
    let mut instructions = vec![system_instruction::create_account(
        &context.payer.pubkey(),
        &mint.pubkey(),
        rent.minimum_balance(space),
        space as u64,
        &spl_token_2022::id(),
    )];
    match kind {
        ExtensionKind::PermanentDelegate => {
            instructions.push(
                spl_token_2022::instruction::initialize_permanent_delegate(
                    &spl_token_2022::id(),
                    &mint.pubkey(),
                    &template.mint_authority.pubkey(),
                )
                .unwrap(),
            );
        }
        ExtensionKind::TransferFee => {
            instructions.push(
                spl_token_2022::extension::transfer_fee::instruction::initialize_transfer_fee_config(
                    &spl_token_2022::id(),
                    &mint.pubkey(),
                    Some(&template.mint_authority.pubkey()),
                    Some(&template.mint_authority.pubkey()),
                    100,
                    10,
                )
                .unwrap(),
            );
        }
        ExtensionKind::MetadataPointer => {
            instructions.push(
                spl_token_2022::extension::metadata_pointer::instruction::initialize(
                    &spl_token_2022::id(),
                    &mint.pubkey(),
                    Some(template.mint_authority.pubkey()),
                    Some(mint.pubkey()),
                )
                .unwrap(),
            );
        }
    }
    instructions.push(
        spl_token_2022::instruction::initialize_mint2(
            &spl_token_2022::id(),
            &mint.pubkey(),
            &template.mint_authority.pubkey(),
            None,
            6,
        )
        .unwrap(),
    );
    send(context, &instructions, &[&mint]).await.unwrap();
    let contract_id = match kind {
        ExtensionKind::PermanentDelegate => contract_seed("88888888-8888-4888-8888-888888888888"),
        ExtensionKind::TransferFee => contract_seed("99999999-9999-4999-8999-999999999999"),
        ExtensionKind::MetadataPointer => contract_seed("cccccccc-cccc-4ccc-8ccc-cccccccccccc"),
    };
    let mut ix = initialize_ix(
        &Parties {
            buyer: Keypair::from_bytes(&template.buyer.to_bytes()).unwrap(),
            seller: Keypair::from_bytes(&template.seller.to_bytes()).unwrap(),
            arbitrator: Keypair::from_bytes(&template.arbitrator.to_bytes()).unwrap(),
            mint_authority: Keypair::from_bytes(&template.mint_authority.to_bytes()).unwrap(),
            mint,
            buyer_ata: template.buyer_ata,
            seller_ata: template.seller_ata,
            contract_id,
            escrow: escrow_pda(&contract_id).0,
        },
        AMOUNT,
    );
    let escrow_key = ix.accounts[0].pubkey;
    let mint_key = ix.accounts[1].pubkey;
    ix.accounts[2].pubkey =
        get_associated_token_address_with_program_id(&escrow_key, &mint_key, &spl_token_2022::id());
    ix.accounts[6].pubkey = spl_token_2022::id();
    send(context, &[ix], &[&template.buyer]).await
}

#[tokio::test]
async fn cancellation_requires_both_parties_and_is_only_allowed_before_funding() {
    let mut context = start().await;
    let funded = funded_parties(&mut context, "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", 0).await;
    let cancel = Instruction {
        program_id: sdk(ESCROW_ID),
        accounts: accounts::Cancel {
            escrow: funded.escrow,
            mint: anchor_key(&funded.mint.pubkey()),
            vault: anchor_key(&get_associated_token_address(
                &sdk(funded.escrow),
                &funded.mint.pubkey(),
            )),
            buyer_ata: anchor_key(&funded.buyer_ata),
            depositor: anchor_key(&funded.buyer.pubkey()),
            beneficiary: anchor_key(&funded.seller.pubkey()),
            token_program: anchor_key(&spl_token::id()),
        }
        .to_account_metas(None),
        data: instruction::Cancel {}.data(),
    };
    assert_eq!(
        anchor_error(
            send(
                &mut context,
                &[cancel.clone()],
                &[&funded.buyer, &funded.seller]
            )
            .await
        ),
        code_of(EscrowError::InvalidState)
    );
    let parties = accepted_parties(&mut context, "abababab-abab-4bab-8bab-abababababab", 0).await;
    let cancel = cancel_ix(&parties, &parties.buyer_ata);
    let stranger = Keypair::new();
    fund(&mut context, &stranger, 1_000_000_000).await;
    let mut forged = cancel.clone();
    forged.accounts[4].pubkey = anchor_key(&stranger.pubkey());
    assert_eq!(
        anchor_error(send(&mut context, &[forged], &[&stranger, &parties.seller]).await),
        code_of(EscrowError::Unauthorized)
    );
    send(&mut context, &[cancel], &[&parties.buyer, &parties.seller])
        .await
        .unwrap();
    assert_eq!(
        balance(&mut context.banks_client, parties.buyer_ata).await,
        AMOUNT
    );
    let stored = load_escrow(&mut context.banks_client, parties.escrow).await;
    assert_eq!(stored.status, EscrowStatus::Cancelled);
    assert_eq!(stored.settlement, Settlement::MutualCancel);
}

#[tokio::test]
async fn release_decision_lets_only_the_seller_claim() {
    let mut context = start().await;
    let parties = funded_parties(&mut context, "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", 0).await;
    send(
        &mut context,
        &[party_ix(
            parties.escrow,
            &parties.buyer,
            instruction::OpenDispute {}.data(),
        )],
        &[&parties.buyer],
    )
    .await
    .unwrap();
    send(
        &mut context,
        &[decide_ix(
            &parties,
            &parties.arbitrator,
            DisputeDecision::Release,
            0,
            AMOUNT,
        )],
        &[&parties.arbitrator],
    )
    .await
    .unwrap();
    assert_eq!(
        anchor_error(
            send(
                &mut context,
                &[claim_ix(&parties, &parties.buyer, &parties.buyer_ata)],
                &[&parties.buyer],
            )
            .await
        ),
        code_of(EscrowError::NothingToClaim)
    );
    send(
        &mut context,
        &[claim_ix(&parties, &parties.seller, &parties.seller_ata)],
        &[&parties.seller],
    )
    .await
    .unwrap();
    assert_eq!(
        balance(&mut context.banks_client, parties.seller_ata).await,
        AMOUNT
    );
    let stored = load_escrow(&mut context.banks_client, parties.escrow).await;
    assert_eq!(stored.status, EscrowStatus::Settled);
    assert_eq!(stored.settlement, Settlement::ArbitratorRelease);
    assert_eq!(
        anchor_error(
            send(
                &mut context,
                &[claim_ix(&parties, &parties.seller, &parties.seller_ata)],
                &[&parties.seller],
            )
            .await
        ),
        code_of(EscrowError::InvalidState)
    );
}

fn cancel_ix(parties: &Parties, destination: &SdkPubkey) -> Instruction {
    Instruction {
        program_id: sdk(ESCROW_ID),
        accounts: accounts::Cancel {
            escrow: parties.escrow,
            mint: anchor_key(&parties.mint.pubkey()),
            vault: anchor_key(&get_associated_token_address(
                &sdk(parties.escrow),
                &parties.mint.pubkey(),
            )),
            buyer_ata: anchor_key(destination),
            depositor: anchor_key(&parties.buyer.pubkey()),
            beneficiary: anchor_key(&parties.seller.pubkey()),
            token_program: anchor_key(&spl_token::id()),
        }
        .to_account_metas(None),
        data: instruction::Cancel {}.data(),
    }
}

fn close_ix(parties: &Parties, depositor: &Keypair) -> Instruction {
    Instruction {
        program_id: sdk(ESCROW_ID),
        accounts: accounts::CloseEscrow {
            escrow: parties.escrow,
            mint: anchor_key(&parties.mint.pubkey()),
            vault: anchor_key(&get_associated_token_address(
                &sdk(parties.escrow),
                &parties.mint.pubkey(),
            )),
            depositor: anchor_key(&depositor.pubkey()),
            token_program: anchor_key(&spl_token::id()),
        }
        .to_account_metas(None),
        data: instruction::CloseEscrow {}.data(),
    }
}

async fn open_dispute(context: &mut ProgramTestContext, parties: &Parties, authority: &Keypair) {
    send(
        context,
        &[party_ix(
            parties.escrow,
            authority,
            instruction::OpenDispute {}.data(),
        )],
        &[authority],
    )
    .await
    .unwrap();
}

#[tokio::test]
async fn account_layout_and_plain_token_2022_are_stable() {
    let mut context = start().await;
    let buyer = Keypair::new();
    let seller = Keypair::new();
    let arbitrator = Keypair::new();
    let mint_authority = Keypair::new();
    fund(&mut context, &buyer, 2_000_000_000).await;
    let mint = create_mint(&mut context, &mint_authority, None, 6).await;
    let contract_id = contract_seed("dddddddd-dddd-4ddd-8ddd-dddddddddddd");
    let parties = Parties {
        buyer,
        seller,
        arbitrator,
        mint_authority,
        mint,
        buyer_ata: SdkPubkey::new_unique(),
        seller_ata: SdkPubkey::new_unique(),
        contract_id,
        escrow: escrow_pda(&contract_id).0,
    };
    assert_eq!(
        anchor_error(initialize(&mut context, &parties, 0).await),
        code_of(EscrowError::InvalidAmount)
    );
    initialize(&mut context, &parties, AMOUNT).await.unwrap();
    let raw = context
        .banks_client
        .get_account(sdk(parties.escrow))
        .await
        .unwrap()
        .expect("escrow");
    assert_eq!(raw.data.len(), 261);
    assert_eq!(&raw.data[0..8], &hex_bytes("1fd57bbbba16da9b"));
    assert_eq!(&raw.data[8..40], &parties.contract_id);
    assert_eq!(read_u64(&raw.data, 200), AMOUNT);
    assert_eq!(read_i64(&raw.data, 208), DUE_AT);
    assert_eq!(read_i64(&raw.data, 216), REVIEW_SECS);
    assert_eq!(read_i64(&raw.data, 224), DISPUTE_TIMEOUT_SECS);
    assert_eq!(read_i64(&raw.data, 232), 0);
    assert_eq!(raw.data[256], EscrowStatus::Accepted as u8);
    assert_eq!(raw.data[257], Settlement::None as u8);
    assert_eq!(raw.data[260], bump_of(&parties.contract_id));
    assert_eq!(
        anchor_error(
            send(
                &mut context,
                &[party_ix(
                    parties.escrow,
                    &parties.seller,
                    instruction::Deliver {}.data(),
                )],
                &[&parties.seller],
            )
            .await
        ),
        code_of(EscrowError::InvalidState)
    );
    assert_eq!(
        anchor_error(
            send(
                &mut context,
                &[party_ix(
                    parties.escrow,
                    &parties.buyer,
                    instruction::OpenDispute {}.data(),
                )],
                &[&parties.buyer],
            )
            .await
        ),
        code_of(EscrowError::InvalidState)
    );

    let token_2022_mint = Keypair::new();
    let payer = context.payer.pubkey();
    let mint_authority = parties.mint_authority.pubkey();
    let rent = context.banks_client.get_rent().await.unwrap();
    let space = spl_token_2022::state::Mint::LEN;
    send(
        &mut context,
        &[
            system_instruction::create_account(
                &payer,
                &token_2022_mint.pubkey(),
                rent.minimum_balance(space),
                space as u64,
                &spl_token_2022::id(),
            ),
            spl_token_2022::instruction::initialize_mint2(
                &spl_token_2022::id(),
                &token_2022_mint.pubkey(),
                &mint_authority,
                None,
                6,
            )
            .unwrap(),
        ],
        &[&token_2022_mint],
    )
    .await
    .unwrap();
    let clean_id = contract_seed("eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee");
    let mut clean = initialize_ix(
        &Parties {
            buyer: Keypair::from_bytes(&parties.buyer.to_bytes()).unwrap(),
            seller: Keypair::from_bytes(&parties.seller.to_bytes()).unwrap(),
            arbitrator: Keypair::from_bytes(&parties.arbitrator.to_bytes()).unwrap(),
            mint_authority: Keypair::from_bytes(&parties.mint_authority.to_bytes()).unwrap(),
            mint: token_2022_mint,
            buyer_ata: parties.buyer_ata,
            seller_ata: parties.seller_ata,
            contract_id: clean_id,
            escrow: escrow_pda(&clean_id).0,
        },
        AMOUNT,
    );
    let escrow_key = clean.accounts[0].pubkey;
    let mint_key = clean.accounts[1].pubkey;
    clean.accounts[2].pubkey =
        get_associated_token_address_with_program_id(&escrow_key, &mint_key, &spl_token_2022::id());
    clean.accounts[6].pubkey = spl_token_2022::id();
    send(&mut context, &[clean], &[&parties.buyer])
        .await
        .unwrap();
    assert_eq!(
        load_escrow(&mut context.banks_client, escrow_pda(&clean_id).0)
            .await
            .status,
        EscrowStatus::Accepted
    );
}

fn hex_bytes(value: &str) -> [u8; 8] {
    let mut out = [0u8; 8];
    for index in 0..8 {
        out[index] = u8::from_str_radix(&value[index * 2..index * 2 + 2], 16).unwrap();
    }
    out
}

fn read_u64(data: &[u8], offset: usize) -> u64 {
    u64::from_le_bytes(data[offset..offset + 8].try_into().unwrap())
}

fn read_i64(data: &[u8], offset: usize) -> i64 {
    i64::from_le_bytes(data[offset..offset + 8].try_into().unwrap())
}

#[tokio::test]
async fn partial_seventy_thirty_supports_both_claim_orders() {
    let mut context = start().await;
    let first = funded_parties(&mut context, "12121212-1212-4212-8212-121212121212", 0).await;
    open_dispute(&mut context, &first, &first.seller).await;
    send(
        &mut context,
        &[decide_ix(
            &first,
            &first.arbitrator,
            DisputeDecision::Partial,
            700_000,
            300_000,
        )],
        &[&first.arbitrator],
    )
    .await
    .unwrap();
    let intruder = Keypair::new();
    fund(&mut context, &intruder, 1_000_000_000).await;
    let intruder_ata = create_ata(&mut context, &intruder.pubkey(), &first.mint.pubkey()).await;
    assert_eq!(
        anchor_error(
            send(
                &mut context,
                &[claim_ix(&first, &intruder, &intruder_ata)],
                &[&intruder],
            )
            .await
        ),
        code_of(EscrowError::Unauthorized)
    );
    send(
        &mut context,
        &[claim_ix(&first, &first.seller, &first.seller_ata)],
        &[&first.seller],
    )
    .await
    .unwrap();
    assert_eq!(
        anchor_error(
            send(
                &mut context,
                &[claim_ix(&first, &first.seller, &first.seller_ata)],
                &[&first.seller],
            )
            .await
        ),
        code_of(EscrowError::AlreadyClaimed)
    );
    assert_eq!(
        balance(
            &mut context.banks_client,
            get_associated_token_address(&sdk(first.escrow), &first.mint.pubkey())
        )
        .await,
        700_000
    );
    send(
        &mut context,
        &[claim_ix(&first, &first.buyer, &first.buyer_ata)],
        &[&first.buyer],
    )
    .await
    .unwrap();
    assert_eq!(
        anchor_error(
            send(
                &mut context,
                &[claim_ix(&first, &first.buyer, &first.buyer_ata)],
                &[&first.buyer],
            )
            .await
        ),
        code_of(EscrowError::InvalidState)
    );
    assert_eq!(
        balance(&mut context.banks_client, first.buyer_ata).await,
        700_000
    );
    assert_eq!(
        balance(&mut context.banks_client, first.seller_ata).await,
        300_000
    );

    let second = funded_parties(&mut context, "13131313-1313-4313-8313-131313131313", 0).await;
    open_dispute(&mut context, &second, &second.buyer).await;
    send(
        &mut context,
        &[decide_ix(
            &second,
            &second.arbitrator,
            DisputeDecision::Partial,
            300_000,
            700_000,
        )],
        &[&second.arbitrator],
    )
    .await
    .unwrap();
    send(
        &mut context,
        &[claim_ix(&second, &second.buyer, &second.buyer_ata)],
        &[&second.buyer],
    )
    .await
    .unwrap();
    send(
        &mut context,
        &[claim_ix(&second, &second.seller, &second.seller_ata)],
        &[&second.seller],
    )
    .await
    .unwrap();
    assert_eq!(
        balance(&mut context.banks_client, second.buyer_ata).await,
        300_000
    );
    assert_eq!(
        balance(&mut context.banks_client, second.seller_ata).await,
        700_000
    );
    assert_eq!(
        load_escrow(&mut context.banks_client, second.escrow)
            .await
            .status,
        EscrowStatus::Settled
    );
}

#[tokio::test]
async fn unauthorized_accounts_amounts_and_states_are_rejected() {
    let mut context = start().await;
    let parties = funded_parties(&mut context, "14141414-1414-4414-8414-141414141414", 0).await;
    let stranger = Keypair::new();
    fund(&mut context, &stranger, 1_000_000_000).await;

    let mut stranger_deposit = deposit_ix(&parties);
    stranger_deposit.accounts[4].pubkey = stranger.pubkey();
    assert!(send(&mut context, &[stranger_deposit], &[&stranger])
        .await
        .is_err());
    let mut wrong_vault = deposit_ix(&parties);
    wrong_vault.accounts[3].pubkey = parties.buyer_ata;
    assert!(send(&mut context, &[wrong_vault], &[&parties.buyer])
        .await
        .is_err());

    assert_eq!(
        anchor_error(
            send(
                &mut context,
                &[party_ix(
                    parties.escrow,
                    &parties.seller,
                    instruction::ConfirmReceipt {}.data(),
                )],
                &[&parties.seller],
            )
            .await
        ),
        code_of(EscrowError::Unauthorized)
    );
    open_dispute(&mut context, &parties, &parties.buyer).await;
    assert_eq!(
        anchor_error(
            send(
                &mut context,
                &[party_ix(
                    parties.escrow,
                    &parties.seller,
                    instruction::Deliver {}.data(),
                )],
                &[&parties.seller],
            )
            .await
        ),
        code_of(EscrowError::InvalidState)
    );
    assert_eq!(
        anchor_error(
            send(
                &mut context,
                &[party_ix(
                    parties.escrow,
                    &parties.buyer,
                    instruction::OpenDispute {}.data(),
                )],
                &[&parties.buyer],
            )
            .await
        ),
        code_of(EscrowError::InvalidState)
    );
    assert_eq!(
        anchor_error(
            send(
                &mut context,
                &[decide_ix(
                    &parties,
                    &parties.buyer,
                    DisputeDecision::Release,
                    0,
                    AMOUNT,
                )],
                &[&parties.buyer],
            )
            .await
        ),
        code_of(EscrowError::Unauthorized)
    );
    assert_eq!(
        anchor_error(
            send(
                &mut context,
                &[decide_ix(
                    &parties,
                    &parties.arbitrator,
                    DisputeDecision::Release,
                    1,
                    AMOUNT - 1,
                )],
                &[&parties.arbitrator],
            )
            .await
        ),
        code_of(EscrowError::AmountMismatch)
    );
    assert_eq!(
        anchor_error(
            send(
                &mut context,
                &[cancel_ix(&parties, &parties.buyer_ata)],
                &[&parties.buyer, &parties.seller],
            )
            .await
        ),
        code_of(EscrowError::InvalidState)
    );
    assert!(send(
        &mut context,
        &[cancel_ix(&parties, &parties.seller_ata)],
        &[&parties.buyer, &parties.seller],
    )
    .await
    .is_err());
    assert_eq!(
        anchor_error(
            send(
                &mut context,
                &[close_ix(&parties, &parties.buyer)],
                &[&parties.buyer]
            )
            .await
        ),
        code_of(EscrowError::InvalidState)
    );
    assert!(send(
        &mut context,
        &[close_ix(&parties, &parties.seller)],
        &[&parties.seller],
    )
    .await
    .is_err());

    send(
        &mut context,
        &[decide_ix(
            &parties,
            &parties.arbitrator,
            DisputeDecision::Refund,
            AMOUNT,
            0,
        )],
        &[&parties.arbitrator],
    )
    .await
    .unwrap();
    send(
        &mut context,
        &[claim_ix(&parties, &parties.buyer, &parties.buyer_ata)],
        &[&parties.buyer],
    )
    .await
    .unwrap();
    mint_to(
        &mut context,
        &parties.mint.pubkey(),
        &get_associated_token_address(&sdk(parties.escrow), &parties.mint.pubkey()),
        &parties.mint_authority,
        1,
    )
    .await;
    assert_eq!(
        anchor_error(
            send(
                &mut context,
                &[close_ix(&parties, &parties.buyer)],
                &[&parties.buyer]
            )
            .await
        ),
        code_of(EscrowError::FundsRemain)
    );
}
