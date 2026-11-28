#![allow(unexpected_cfgs)]
#![allow(clippy::result_large_err)]

use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::AssociatedToken,
    token_interface::{self, CloseAccount, Mint, TokenAccount, TokenInterface, TransferChecked},
};
use spl_token_2022::extension::transfer_fee::TransferFeeConfig;
use spl_token_2022::extension::{
    permanent_delegate::PermanentDelegate, BaseStateWithExtensions, StateWithExtensions,
};

declare_id!("FPLLeb8QKhUCxEh7z3KZWq4rPT7ViZDf1TJZyXRzBxrW");

/// Seed prefix. The second seed is the 32-byte contract id.
/// See `programs/escrow/CONTRACT_ID.md` for the UTF-8 SHA-256 encoding shared
/// with the backend and the frontend.
pub const ESCROW_SEED: &[u8] = b"escrow";

/// Configurable deadlines, in seconds. The floor is one minute so a demo can
/// still use a short window. The ceiling is ninety days.
pub const MIN_PERIOD_SECS: i64 = 60;
pub const MAX_PERIOD_SECS: i64 = 90 * 24 * 60 * 60;

#[program]
pub mod escrow {
    use super::*;

    pub fn initialize(
        ctx: Context<Initialize>,
        contract_id: [u8; 32],
        amount_minor: u64,
        due_at: i64,
        review_period_secs: i64,
        dispute_timeout_secs: i64,
    ) -> Result<()> {
        require!(amount_minor > 0, EscrowError::InvalidAmount);
        require!(
            (MIN_PERIOD_SECS..=MAX_PERIOD_SECS).contains(&review_period_secs),
            EscrowError::InvalidPeriod
        );
        require!(
            (MIN_PERIOD_SECS..=MAX_PERIOD_SECS).contains(&dispute_timeout_secs),
            EscrowError::InvalidPeriod
        );
        let now = Clock::get()?.unix_timestamp;
        require!(due_at > now, EscrowError::InvalidDeadline);
        let depositor = ctx.accounts.depositor.key();
        let beneficiary = ctx.accounts.beneficiary.key();
        let arbitrator = ctx.accounts.arbitrator.key();
        require!(depositor != Pubkey::default(), EscrowError::InvalidParty);
        require!(beneficiary != Pubkey::default(), EscrowError::InvalidParty);
        require!(arbitrator != Pubkey::default(), EscrowError::InvalidParty);
        require!(depositor != beneficiary, EscrowError::PartiesMustDiffer);
        require!(arbitrator != depositor, EscrowError::ArbitratorIsParty);
        require!(arbitrator != beneficiary, EscrowError::ArbitratorIsParty);
        require_keys_eq!(
            *ctx.accounts.mint.to_account_info().owner,
            ctx.accounts.token_program.key(),
            EscrowError::TokenProgramMismatch
        );
        assert_safe_mint(&ctx.accounts.mint.to_account_info())?;

        let escrow = &mut ctx.accounts.escrow;
        escrow.contract_id = contract_id;
        escrow.mint = ctx.accounts.mint.key();
        escrow.depositor = depositor;
        escrow.beneficiary = beneficiary;
        escrow.arbitrator = arbitrator;
        escrow.token_program = ctx.accounts.token_program.key();
        escrow.amount_minor = amount_minor;
        escrow.due_at = due_at;
        escrow.review_period_secs = review_period_secs;
        escrow.dispute_timeout_secs = dispute_timeout_secs;
        escrow.disputed_at = 0;
        escrow.buyer_allocation = 0;
        escrow.seller_allocation = 0;
        escrow.status = EscrowStatus::Accepted;
        escrow.settlement = Settlement::None;
        escrow.buyer_claimed = false;
        escrow.seller_claimed = false;
        escrow.bump = ctx.bumps.escrow;
        emit_status(contract_id, EscrowStatus::Accepted);
        Ok(())
    }

    pub fn deposit(ctx: Context<Deposit>) -> Result<()> {
        require!(
            ctx.accounts.escrow.status == EscrowStatus::Accepted,
            EscrowError::InvalidState
        );
        require_keys_eq!(
            ctx.accounts.depositor.key(),
            ctx.accounts.escrow.depositor,
            EscrowError::Unauthorized
        );
        let now = Clock::get()?.unix_timestamp;
        require!(
            now < ctx.accounts.escrow.due_at,
            EscrowError::InvalidDeadline
        );
        let amount = ctx.accounts.escrow.amount_minor;
        let contract_id = ctx.accounts.escrow.contract_id;
        // Status first, so a token-program callback cannot deposit twice.
        // A failed transfer aborts the whole transaction.
        ctx.accounts.escrow.status = EscrowStatus::Funded;
        transfer_from_depositor(&ctx, amount)?;
        ctx.accounts.vault.reload()?;
        require!(
            ctx.accounts.vault.amount >= amount,
            EscrowError::InsufficientVault
        );
        emit_status(contract_id, EscrowStatus::Funded);
        Ok(())
    }

    pub fn deliver(ctx: Context<PartyAction>) -> Result<()> {
        require_keys_eq!(
            ctx.accounts.authority.key(),
            ctx.accounts.escrow.beneficiary,
            EscrowError::Unauthorized
        );
        require!(
            ctx.accounts.escrow.status == EscrowStatus::Funded,
            EscrowError::InvalidState
        );
        let contract_id = ctx.accounts.escrow.contract_id;
        ctx.accounts.escrow.status = EscrowStatus::Delivered;
        emit_status(contract_id, EscrowStatus::Delivered);
        Ok(())
    }

    pub fn confirm_receipt(ctx: Context<PartyAction>) -> Result<()> {
        require_keys_eq!(
            ctx.accounts.authority.key(),
            ctx.accounts.escrow.depositor,
            EscrowError::Unauthorized
        );
        require!(
            ctx.accounts.escrow.status == EscrowStatus::Delivered,
            EscrowError::InvalidState
        );
        let contract_id = ctx.accounts.escrow.contract_id;
        ctx.accounts.escrow.status = EscrowStatus::Confirmed;
        emit_status(contract_id, EscrowStatus::Confirmed);
        Ok(())
    }

    pub fn open_dispute(ctx: Context<PartyAction>) -> Result<()> {
        let status = ctx.accounts.escrow.status;
        require!(
            status == EscrowStatus::Funded
                || status == EscrowStatus::Delivered
                || status == EscrowStatus::Confirmed,
            EscrowError::InvalidState
        );
        let authority = ctx.accounts.authority.key();
        require!(
            authority == ctx.accounts.escrow.depositor
                || authority == ctx.accounts.escrow.beneficiary,
            EscrowError::Unauthorized
        );
        let contract_id = ctx.accounts.escrow.contract_id;
        ctx.accounts.escrow.disputed_at = Clock::get()?.unix_timestamp;
        ctx.accounts.escrow.status = EscrowStatus::Disputed;
        emit_status(contract_id, EscrowStatus::Disputed);
        Ok(())
    }

    /// Records a full refund allocation when a deadline has passed.
    /// This instruction never transfers tokens.
    ///
    /// - `Funded` or `Delivered`, after `due_at + review_period_secs`: the buyer
    ///   never confirmed, so the deposit becomes the buyer's allocation.
    /// - `Disputed`, after `disputed_at + dispute_timeout_secs`: the arbitrator
    ///   recorded no decision, so the same full refund is recorded.
    ///
    /// `Confirmed` cannot expire. A dispute opened before the review deadline
    /// blocks the review refund until the arbitrator timeout. Unclaimed
    /// allocations stay in the vault until the entitled party claims them.
    pub fn expire(ctx: Context<Expire>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let escrow = &ctx.accounts.escrow;
        let authority = ctx.accounts.authority.key();
        require!(
            authority == escrow.depositor || authority == escrow.beneficiary,
            EscrowError::Unauthorized
        );
        let settlement = match escrow.status {
            EscrowStatus::Funded | EscrowStatus::Delivered => {
                let deadline = escrow.due_at.saturating_add(escrow.review_period_secs);
                require!(now > deadline, EscrowError::InvalidDeadline);
                Settlement::ExpiredUnconfirmed
            }
            EscrowStatus::Disputed => {
                require!(escrow.disputed_at > 0, EscrowError::InvalidState);
                let deadline = escrow
                    .disputed_at
                    .saturating_add(escrow.dispute_timeout_secs);
                require!(now > deadline, EscrowError::InvalidDeadline);
                Settlement::ExpiredArbitrator
            }
            _ => return err!(EscrowError::InvalidState),
        };
        require!(
            ctx.accounts.vault.amount >= escrow.amount_minor,
            EscrowError::InsufficientVault
        );
        let amount = escrow.amount_minor;
        let contract_id = escrow.contract_id;
        let escrow = &mut ctx.accounts.escrow;
        escrow.buyer_allocation = amount;
        escrow.seller_allocation = 0;
        escrow.buyer_claimed = false;
        escrow.seller_claimed = false;
        escrow.settlement = settlement;
        escrow.status = EscrowStatus::AwaitingClaims;
        emit_status(contract_id, EscrowStatus::AwaitingClaims);
        Ok(())
    }

    /// Records the arbitrator decision. This instruction never transfers tokens.
    pub fn decide(
        ctx: Context<Decide>,
        decision: DisputeDecision,
        buyer_amount: u64,
        seller_amount: u64,
    ) -> Result<()> {
        require!(
            ctx.accounts.escrow.status == EscrowStatus::Disputed,
            EscrowError::InvalidState
        );
        require_keys_eq!(
            ctx.accounts.arbitrator.key(),
            ctx.accounts.escrow.arbitrator,
            EscrowError::Unauthorized
        );
        require!(
            ctx.accounts.vault.amount >= ctx.accounts.escrow.amount_minor,
            EscrowError::InsufficientVault
        );
        let amount = ctx.accounts.escrow.amount_minor;
        let (buyer_allocation, seller_allocation, settlement) = match decision {
            DisputeDecision::Release => {
                require!(
                    buyer_amount == 0 && seller_amount == amount,
                    EscrowError::AmountMismatch
                );
                (0, amount, Settlement::ArbitratorRelease)
            }
            DisputeDecision::Refund => {
                require!(
                    buyer_amount == amount && seller_amount == 0,
                    EscrowError::AmountMismatch
                );
                (amount, 0, Settlement::ArbitratorRefund)
            }
            DisputeDecision::Partial => {
                require!(
                    buyer_amount > 0 && seller_amount > 0,
                    EscrowError::PartialRequiresBoth
                );
                let sum = buyer_amount
                    .checked_add(seller_amount)
                    .ok_or(EscrowError::AmountMismatch)?;
                require!(sum == amount, EscrowError::AmountMismatch);
                (buyer_amount, seller_amount, Settlement::ArbitratorPartial)
            }
        };
        let contract_id = ctx.accounts.escrow.contract_id;
        let escrow = &mut ctx.accounts.escrow;
        escrow.buyer_allocation = buyer_allocation;
        escrow.seller_allocation = seller_allocation;
        escrow.buyer_claimed = false;
        escrow.seller_claimed = false;
        escrow.settlement = settlement;
        escrow.status = EscrowStatus::AwaitingClaims;
        emit_status(contract_id, EscrowStatus::AwaitingClaims);
        Ok(())
    }

    /// Happy path. Buyer confirmation is already stored. Destination is the seller ATA.
    pub fn release(ctx: Context<Release>) -> Result<()> {
        require!(
            ctx.accounts.escrow.status == EscrowStatus::Confirmed,
            EscrowError::InvalidState
        );
        let authority = ctx.accounts.authority.key();
        require!(
            authority == ctx.accounts.escrow.depositor
                || authority == ctx.accounts.escrow.beneficiary,
            EscrowError::Unauthorized
        );
        let amount = ctx.accounts.escrow.amount_minor;
        require!(
            ctx.accounts.vault.amount >= amount,
            EscrowError::InsufficientVault
        );
        let contract_id = ctx.accounts.escrow.contract_id;
        {
            let escrow = &mut ctx.accounts.escrow;
            escrow.buyer_allocation = 0;
            escrow.seller_allocation = amount;
            escrow.buyer_claimed = false;
            escrow.seller_claimed = true;
            escrow.settlement = Settlement::BuyerConfirmed;
            escrow.status = EscrowStatus::Settled;
        }
        transfer_from_vault(
            &ctx.accounts.escrow,
            &ctx.accounts.vault,
            &ctx.accounts.mint,
            &ctx.accounts.seller_ata,
            &ctx.accounts.token_program,
            amount,
        )?;
        emit_status(contract_id, EscrowStatus::Settled);
        Ok(())
    }

    /// Withdraws the signer's own allocation after an arbitrator decision.
    pub fn claim(ctx: Context<Claim>) -> Result<()> {
        let status = ctx.accounts.escrow.status;
        require!(
            status == EscrowStatus::AwaitingClaims || status == EscrowStatus::PartiallySettled,
            EscrowError::InvalidState
        );
        let claimant = ctx.accounts.claimant.key();
        let is_buyer = claimant == ctx.accounts.escrow.depositor;
        let is_seller = claimant == ctx.accounts.escrow.beneficiary;
        require!(is_buyer || is_seller, EscrowError::Unauthorized);
        let allocation = if is_buyer {
            ctx.accounts.escrow.buyer_allocation
        } else {
            ctx.accounts.escrow.seller_allocation
        };
        let already_claimed = if is_buyer {
            ctx.accounts.escrow.buyer_claimed
        } else {
            ctx.accounts.escrow.seller_claimed
        };
        require!(!already_claimed, EscrowError::AlreadyClaimed);
        require!(allocation > 0, EscrowError::NothingToClaim);
        require!(
            ctx.accounts.vault.amount >= allocation,
            EscrowError::InsufficientVault
        );
        let contract_id = ctx.accounts.escrow.contract_id;
        {
            let escrow = &mut ctx.accounts.escrow;
            if is_buyer {
                escrow.buyer_claimed = true;
            } else {
                escrow.seller_claimed = true;
            }
            let buyer_done = escrow.buyer_claimed || escrow.buyer_allocation == 0;
            let seller_done = escrow.seller_claimed || escrow.seller_allocation == 0;
            escrow.status = if buyer_done && seller_done {
                EscrowStatus::Settled
            } else {
                EscrowStatus::PartiallySettled
            };
        }
        transfer_from_vault(
            &ctx.accounts.escrow,
            &ctx.accounts.vault,
            &ctx.accounts.mint,
            &ctx.accounts.destination,
            &ctx.accounts.token_program,
            allocation,
        )?;
        emit!(AllocationClaimed {
            contract_id,
            claimant,
            amount: allocation,
        });
        emit_status(contract_id, ctx.accounts.escrow.status);
        Ok(())
    }

    /// Both parties agree to abandon the escrow.
    ///
    /// Cancellation is only available before funding. Both parties must sign.
    pub fn cancel(ctx: Context<Cancel>) -> Result<()> {
        let contract_id = ctx.accounts.escrow.contract_id;
        require!(
            ctx.accounts.escrow.status == EscrowStatus::Accepted,
            EscrowError::InvalidState
        );
        require_keys_eq!(
            ctx.accounts.depositor.key(),
            ctx.accounts.escrow.depositor,
            EscrowError::Unauthorized
        );
        require_keys_eq!(
            ctx.accounts.beneficiary.key(),
            ctx.accounts.escrow.beneficiary,
            EscrowError::Unauthorized
        );
        require!(ctx.accounts.vault.amount == 0, EscrowError::FundsRemain);
        let escrow = &mut ctx.accounts.escrow;
        escrow.buyer_allocation = 0;
        escrow.seller_allocation = 0;
        escrow.buyer_claimed = false;
        escrow.seller_claimed = false;
        escrow.settlement = Settlement::MutualCancel;
        escrow.status = EscrowStatus::Cancelled;
        emit_status(contract_id, EscrowStatus::Cancelled);
        Ok(())
    }

    pub fn close_escrow(ctx: Context<CloseEscrow>) -> Result<()> {
        let status = ctx.accounts.escrow.status;
        require!(
            status == EscrowStatus::Accepted
                || status == EscrowStatus::Settled
                || status == EscrowStatus::Cancelled,
            EscrowError::InvalidState
        );
        require!(ctx.accounts.vault.amount == 0, EscrowError::FundsRemain);
        let contract_id = ctx.accounts.escrow.contract_id;
        let bump = ctx.accounts.escrow.bump;
        emit!(EscrowClosed {
            contract_id,
            status,
            settlement: ctx.accounts.escrow.settlement,
            buyer_allocation: ctx.accounts.escrow.buyer_allocation,
            seller_allocation: ctx.accounts.escrow.seller_allocation,
            buyer_claimed: ctx.accounts.escrow.buyer_claimed,
            seller_claimed: ctx.accounts.escrow.seller_claimed,
        });
        let seeds: &[&[u8]] = &[ESCROW_SEED, contract_id.as_ref(), &[bump]];
        let signer = &[seeds];
        token_interface::close_account(CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            CloseAccount {
                account: ctx.accounts.vault.to_account_info(),
                destination: ctx.accounts.depositor.to_account_info(),
                authority: ctx.accounts.escrow.to_account_info(),
            },
            signer,
        ))?;
        Ok(())
    }
}

fn emit_status(contract_id: [u8; 32], status: EscrowStatus) {
    emit!(EscrowStatusChanged {
        contract_id,
        status,
    });
}

fn assert_safe_mint(mint_info: &AccountInfo) -> Result<()> {
    let data = mint_info.try_borrow_data()?;
    let state = StateWithExtensions::<spl_token_2022::state::Mint>::unpack(&data)
        .map_err(|_| error!(EscrowError::InvalidMint))?;
    require!(
        state.base.freeze_authority.is_none(),
        EscrowError::MintFreezeable
    );
    if state.get_extension::<PermanentDelegate>().is_ok() {
        return err!(EscrowError::PermanentDelegateMint);
    }
    if state.get_extension::<TransferFeeConfig>().is_ok() {
        return err!(EscrowError::TransferFeeMint);
    }
    let extensions = state
        .get_extension_types()
        .map_err(|_| error!(EscrowError::InvalidMint))?;
    require!(extensions.is_empty(), EscrowError::UnsafeMintExtension);
    Ok(())
}

fn transfer_from_depositor(ctx: &Context<Deposit>, amount: u64) -> Result<()> {
    let decimals = ctx.accounts.mint.decimals;
    let cpi = CpiContext::new(
        ctx.accounts.token_program.to_account_info(),
        TransferChecked {
            from: ctx.accounts.depositor_token.to_account_info(),
            mint: ctx.accounts.mint.to_account_info(),
            to: ctx.accounts.vault.to_account_info(),
            authority: ctx.accounts.depositor.to_account_info(),
        },
    );
    token_interface::transfer_checked(cpi, amount, decimals)
}

fn transfer_from_vault<'info>(
    escrow: &Account<'info, Escrow>,
    vault: &InterfaceAccount<'info, TokenAccount>,
    mint: &InterfaceAccount<'info, Mint>,
    destination: &InterfaceAccount<'info, TokenAccount>,
    token_program: &Interface<'info, TokenInterface>,
    amount: u64,
) -> Result<()> {
    let contract_id = escrow.contract_id;
    let bump = escrow.bump;
    let seeds: &[&[u8]] = &[ESCROW_SEED, contract_id.as_ref(), &[bump]];
    let signer = &[seeds];
    let cpi = CpiContext::new_with_signer(
        token_program.to_account_info(),
        TransferChecked {
            from: vault.to_account_info(),
            mint: mint.to_account_info(),
            to: destination.to_account_info(),
            authority: escrow.to_account_info(),
        },
        signer,
    );
    token_interface::transfer_checked(cpi, amount, mint.decimals)
}

#[derive(Accounts)]
#[instruction(contract_id: [u8; 32])]
pub struct Initialize<'info> {
    #[account(
        init,
        payer = depositor,
        space = 8 + Escrow::INIT_SPACE,
        seeds = [ESCROW_SEED, contract_id.as_ref()],
        bump
    )]
    pub escrow: Account<'info, Escrow>,
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(
        init,
        payer = depositor,
        associated_token::mint = mint,
        associated_token::authority = escrow,
        associated_token::token_program = token_program
    )]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    #[account(mut)]
    pub depositor: Signer<'info>,
    /// CHECK: The depositor signs this instruction, so the transaction signature commits to this pubkey.
    pub beneficiary: UncheckedAccount<'info>,
    /// CHECK: The depositor signs this instruction, so the transaction signature commits to this pubkey.
    pub arbitrator: UncheckedAccount<'info>,
    pub token_program: Interface<'info, TokenInterface>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Deposit<'info> {
    #[account(
        mut,
        seeds = [ESCROW_SEED, escrow.contract_id.as_ref()],
        bump = escrow.bump
    )]
    pub escrow: Account<'info, Escrow>,
    #[account(constraint = mint.key() == escrow.mint @ EscrowError::MintMismatch)]
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(
        mut,
        token::mint = mint,
        token::authority = depositor,
        token::token_program = token_program
    )]
    pub depositor_token: InterfaceAccount<'info, TokenAccount>,
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = escrow,
        associated_token::token_program = token_program
    )]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    pub depositor: Signer<'info>,
    #[account(constraint = token_program.key() == escrow.token_program @ EscrowError::TokenProgramMismatch)]
    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
pub struct PartyAction<'info> {
    #[account(
        mut,
        seeds = [ESCROW_SEED, escrow.contract_id.as_ref()],
        bump = escrow.bump
    )]
    pub escrow: Account<'info, Escrow>,
    pub authority: Signer<'info>,
}

#[derive(Accounts)]
pub struct Decide<'info> {
    #[account(
        mut,
        seeds = [ESCROW_SEED, escrow.contract_id.as_ref()],
        bump = escrow.bump
    )]
    pub escrow: Account<'info, Escrow>,
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = escrow,
        associated_token::token_program = token_program
    )]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    #[account(constraint = mint.key() == escrow.mint @ EscrowError::MintMismatch)]
    pub mint: InterfaceAccount<'info, Mint>,
    pub arbitrator: Signer<'info>,
    #[account(constraint = token_program.key() == escrow.token_program @ EscrowError::TokenProgramMismatch)]
    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
pub struct Expire<'info> {
    #[account(
        mut,
        seeds = [ESCROW_SEED, escrow.contract_id.as_ref()],
        bump = escrow.bump
    )]
    pub escrow: Account<'info, Escrow>,
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = escrow,
        associated_token::token_program = token_program
    )]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    #[account(constraint = mint.key() == escrow.mint @ EscrowError::MintMismatch)]
    pub mint: InterfaceAccount<'info, Mint>,
    pub authority: Signer<'info>,
    #[account(constraint = token_program.key() == escrow.token_program @ EscrowError::TokenProgramMismatch)]
    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
pub struct Release<'info> {
    #[account(
        mut,
        seeds = [ESCROW_SEED, escrow.contract_id.as_ref()],
        bump = escrow.bump
    )]
    pub escrow: Account<'info, Escrow>,
    #[account(constraint = mint.key() == escrow.mint @ EscrowError::MintMismatch)]
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = escrow,
        associated_token::token_program = token_program
    )]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = escrow.beneficiary,
        associated_token::token_program = token_program
    )]
    pub seller_ata: InterfaceAccount<'info, TokenAccount>,
    pub authority: Signer<'info>,
    #[account(constraint = token_program.key() == escrow.token_program @ EscrowError::TokenProgramMismatch)]
    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
pub struct Claim<'info> {
    #[account(
        mut,
        seeds = [ESCROW_SEED, escrow.contract_id.as_ref()],
        bump = escrow.bump
    )]
    pub escrow: Account<'info, Escrow>,
    #[account(constraint = mint.key() == escrow.mint @ EscrowError::MintMismatch)]
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = escrow,
        associated_token::token_program = token_program
    )]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = claimant,
        associated_token::token_program = token_program
    )]
    pub destination: InterfaceAccount<'info, TokenAccount>,
    pub claimant: Signer<'info>,
    #[account(constraint = token_program.key() == escrow.token_program @ EscrowError::TokenProgramMismatch)]
    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
pub struct Cancel<'info> {
    #[account(
        mut,
        seeds = [ESCROW_SEED, escrow.contract_id.as_ref()],
        bump = escrow.bump
    )]
    pub escrow: Account<'info, Escrow>,
    #[account(constraint = mint.key() == escrow.mint @ EscrowError::MintMismatch)]
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = escrow,
        associated_token::token_program = token_program
    )]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = escrow.depositor,
        associated_token::token_program = token_program
    )]
    pub buyer_ata: InterfaceAccount<'info, TokenAccount>,
    #[account(mut)]
    pub depositor: Signer<'info>,
    pub beneficiary: Signer<'info>,
    #[account(constraint = token_program.key() == escrow.token_program @ EscrowError::TokenProgramMismatch)]
    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
pub struct CloseEscrow<'info> {
    #[account(
        mut,
        seeds = [ESCROW_SEED, escrow.contract_id.as_ref()],
        bump = escrow.bump,
        close = depositor
    )]
    pub escrow: Account<'info, Escrow>,
    #[account(constraint = mint.key() == escrow.mint @ EscrowError::MintMismatch)]
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = escrow,
        associated_token::token_program = token_program
    )]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    #[account(mut, constraint = depositor.key() == escrow.depositor @ EscrowError::Unauthorized)]
    pub depositor: Signer<'info>,
    #[account(constraint = token_program.key() == escrow.token_program @ EscrowError::TokenProgramMismatch)]
    pub token_program: Interface<'info, TokenInterface>,
}

#[account]
#[derive(InitSpace)]
pub struct Escrow {
    pub contract_id: [u8; 32],
    pub mint: Pubkey,
    pub depositor: Pubkey,
    pub beneficiary: Pubkey,
    pub arbitrator: Pubkey,
    pub token_program: Pubkey,
    pub amount_minor: u64,
    pub due_at: i64,
    pub review_period_secs: i64,
    pub dispute_timeout_secs: i64,
    pub disputed_at: i64,
    pub buyer_allocation: u64,
    pub seller_allocation: u64,
    pub status: EscrowStatus,
    pub settlement: Settlement,
    pub buyer_claimed: bool,
    pub seller_claimed: bool,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum EscrowStatus {
    Accepted,
    Funded,
    Delivered,
    Confirmed,
    Disputed,
    AwaitingClaims,
    PartiallySettled,
    Settled,
    Cancelled,
}

/// How the final allocations were chosen. `None` until a settlement path is taken.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum Settlement {
    None,
    BuyerConfirmed,
    MutualCancel,
    ArbitratorRelease,
    ArbitratorRefund,
    ArbitratorPartial,
    ExpiredUnconfirmed,
    ExpiredArbitrator,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq)]
pub enum DisputeDecision {
    Release,
    Refund,
    Partial,
}

#[event]
pub struct EscrowStatusChanged {
    pub contract_id: [u8; 32],
    pub status: EscrowStatus,
}

#[event]
pub struct AllocationClaimed {
    pub contract_id: [u8; 32],
    pub claimant: Pubkey,
    pub amount: u64,
}

/// Durable record emitted immediately before the escrow account is closed.
#[event]
pub struct EscrowClosed {
    pub contract_id: [u8; 32],
    pub status: EscrowStatus,
    pub settlement: Settlement,
    pub buyer_allocation: u64,
    pub seller_allocation: u64,
    pub buyer_claimed: bool,
    pub seller_claimed: bool,
}

#[error_code]
pub enum EscrowError {
    #[msg("The escrow amount must be greater than zero.")]
    InvalidAmount,
    #[msg("A review or dispute period is outside the allowed range.")]
    InvalidPeriod,
    #[msg("The deadline has not been reached, or it has already passed.")]
    InvalidDeadline,
    #[msg("The escrow is not in the required state.")]
    InvalidState,
    #[msg("The signer is not authorized for this action.")]
    Unauthorized,
    #[msg("Buyer, seller and arbitrator must be distinct.")]
    PartiesMustDiffer,
    #[msg("The arbitrator must be distinct from the buyer and the seller.")]
    ArbitratorIsParty,
    #[msg("A party pubkey is missing.")]
    InvalidParty,
    #[msg("The mint does not match the escrow.")]
    MintMismatch,
    #[msg("The token program does not match the escrow mint.")]
    TokenProgramMismatch,
    #[msg("The mint account is not a valid SPL mint.")]
    InvalidMint,
    #[msg("The mint has a freeze authority.")]
    MintFreezeable,
    #[msg("The mint has a permanent delegate.")]
    PermanentDelegateMint,
    #[msg("The mint charges a transfer fee.")]
    TransferFeeMint,
    #[msg("The mint has an unsupported token extension.")]
    UnsafeMintExtension,
    #[msg("The vault does not hold the required amount.")]
    InsufficientVault,
    #[msg("The allocation amounts do not match the escrowed amount.")]
    AmountMismatch,
    #[msg("A partial decision must give a non-zero amount to each party.")]
    PartialRequiresBoth,
    #[msg("This allocation was already withdrawn.")]
    AlreadyClaimed,
    #[msg("This party has no allocation to withdraw.")]
    NothingToClaim,
    #[msg("Tokens remain in the vault.")]
    FundsRemain,
}
