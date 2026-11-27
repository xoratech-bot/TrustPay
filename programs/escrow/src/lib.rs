use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::AssociatedToken,
    token_interface::{self, Mint, TokenAccount, TokenInterface, TransferChecked},
};

declare_id!("FPLLeb8QKhUCxEh7z3KZWq4rPT7ViZDf1TJZyXRzBxrW");

const ESCROW_SEED: &[u8] = b"escrow";
#[program]
pub mod escrow {
    use super::*;

    pub fn initialize(
        ctx: Context<Initialize>,
        contract_id: [u8; 32],
        amount_minor: u64,
    ) -> Result<()> {
        require!(amount_minor > 0, EscrowError::InvalidAmount);

        let escrow = &mut ctx.accounts.escrow;
        escrow.contract_id = contract_id;
        escrow.mint = ctx.accounts.mint.key();
        escrow.depositor = ctx.accounts.depositor.key();
        escrow.beneficiary = ctx.accounts.beneficiary.key();
        escrow.arbitrator = ctx.accounts.arbitrator.key();
        escrow.amount_minor = amount_minor;
        escrow.status = EscrowStatus::Accepted;
        escrow.bump = ctx.bumps.escrow;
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
        let contract_id = ctx.accounts.escrow.contract_id;
        let amount_minor = ctx.accounts.escrow.amount_minor;
        let decimals = ctx.accounts.mint.decimals;

        let transfer = TransferChecked {
            from: ctx.accounts.depositor_vault.to_account_info(),
            mint: ctx.accounts.mint.to_account_info(),
            to: ctx.accounts.escrow_vault.to_account_info(),
            authority: ctx.accounts.depositor.to_account_info(),
        };
        let cpi = CpiContext::new(ctx.accounts.token_program.to_account_info(), transfer);
        token_interface::transfer_checked(
            cpi,
            amount_minor,
            decimals,
        )?;

        ctx.accounts.escrow.status = EscrowStatus::Funded;
        emit!(EscrowStatusChanged {
            contract_id,
            status: EscrowStatus::Funded,
        });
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
        ctx.accounts.escrow.status = EscrowStatus::Delivered;
        Ok(())
    }

    pub fn open_dispute(ctx: Context<PartyAction>) -> Result<()> {
        let escrow = &mut ctx.accounts.escrow;
        require!(
            escrow.status == EscrowStatus::Funded
                || escrow.status == EscrowStatus::Delivered
                || escrow.status == EscrowStatus::InProgress,
            EscrowError::InvalidState
        );
        require!(
            ctx.accounts.authority.key() == escrow.depositor
                || ctx.accounts.authority.key() == escrow.beneficiary,
            EscrowError::Unauthorized
        );
        escrow.status = EscrowStatus::Disputed;
        Ok(())
    }

    pub fn release(ctx: Context<Settlement>) -> Result<()> {
        let escrow = &ctx.accounts.escrow;
        require!(
            escrow.status == EscrowStatus::Delivered
                || escrow.status == EscrowStatus::DisputeRelease,
            EscrowError::InvalidState
        );
        require_keys_eq!(
            ctx.accounts.authority.key(),
            escrow.beneficiary,
            EscrowError::Unauthorized
        );
        settle(ctx, EscrowStatus::Released)
    }

    pub fn refund(ctx: Context<Settlement>) -> Result<()> {
        let escrow = &ctx.accounts.escrow;
        require!(
            escrow.status == EscrowStatus::Disputed
                || escrow.status == EscrowStatus::DisputeRefund,
            EscrowError::InvalidState
        );
        require_keys_eq!(
            ctx.accounts.authority.key(),
            escrow.depositor,
            EscrowError::Unauthorized
        );
        settle(ctx, EscrowStatus::Refunded)
    }

    pub fn decide(ctx: Context<Decision>, decision: DisputeDecision) -> Result<()> {
        let escrow = &mut ctx.accounts.escrow;
        require!(escrow.status == EscrowStatus::Disputed, EscrowError::InvalidState);
        require_keys_eq!(
            ctx.accounts.arbitrator.key(),
            escrow.arbitrator,
            EscrowError::Unauthorized
        );

        escrow.status = match decision {
            DisputeDecision::Release => EscrowStatus::DisputeRelease,
            DisputeDecision::Refund => EscrowStatus::DisputeRefund,
            DisputeDecision::Partial => EscrowStatus::Disputed,
        };
        if matches!(decision, DisputeDecision::Partial) {
            return err!(EscrowError::PartialSettlementNotImplemented);
        }
        Ok(())
    }
}

fn settle(ctx: Context<Settlement>, final_status: EscrowStatus) -> Result<()> {
    let escrow = &ctx.accounts.escrow;
    let contract_id = escrow.contract_id;
    let bump = escrow.bump;
    let seeds: &[&[u8]] = &[
        ESCROW_SEED,
        contract_id.as_ref(),
        &[bump],
    ];
    let signer_seeds = &[seeds];

    let transfer = TransferChecked {
        from: ctx.accounts.escrow_vault.to_account_info(),
        mint: ctx.accounts.mint.to_account_info(),
        to: ctx.accounts.destination.to_account_info(),
        authority: ctx.accounts.escrow.to_account_info(),
    };
    let cpi = CpiContext::new_with_signer(
        ctx.accounts.token_program.to_account_info(),
        transfer,
        signer_seeds,
    );
    token_interface::transfer_checked(
        cpi,
        escrow.amount_minor,
        ctx.accounts.mint.decimals,
    )?;

    ctx.accounts.escrow.status = final_status;
    emit!(EscrowStatusChanged {
        contract_id,
        status: final_status,
    });
    Ok(())
}

#[derive(Accounts)]
#[instruction(contract_id: [u8; 32])]
pub struct Initialize<'info> {
    #[account(
        init,
        payer = payer,
        space = 8 + Escrow::INIT_SPACE,
        seeds = [ESCROW_SEED, contract_id.as_ref()],
        bump
    )]
    pub escrow: Account<'info, Escrow>,
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(
        init,
        payer = payer,
        associated_token::mint = mint,
        associated_token::authority = escrow,
        associated_token::token_program = token_program
    )]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    #[account(mut)]
    pub payer: Signer<'info>,
    pub depositor: UncheckedAccount<'info>,
    pub beneficiary: UncheckedAccount<'info>,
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
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(mut)]
    pub depositor_vault: InterfaceAccount<'info, TokenAccount>,
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = escrow,
        associated_token::token_program = token_program
    )]
    pub escrow_vault: InterfaceAccount<'info, TokenAccount>,
    pub depositor: Signer<'info>,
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
pub struct Settlement<'info> {
    #[account(
        mut,
        seeds = [ESCROW_SEED, escrow.contract_id.as_ref()],
        bump = escrow.bump
    )]
    pub escrow: Account<'info, Escrow>,
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(mut)]
    pub escrow_vault: InterfaceAccount<'info, TokenAccount>,
    #[account(mut)]
    pub destination: InterfaceAccount<'info, TokenAccount>,
    pub authority: Signer<'info>,
    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
pub struct Decision<'info> {
    #[account(
        mut,
        seeds = [ESCROW_SEED, escrow.contract_id.as_ref()],
        bump = escrow.bump
    )]
    pub escrow: Account<'info, Escrow>,
    pub arbitrator: Signer<'info>,
}

#[account]
#[derive(InitSpace)]
pub struct Escrow {
    pub contract_id: [u8; 32],
    pub mint: Pubkey,
    pub depositor: Pubkey,
    pub beneficiary: Pubkey,
    pub arbitrator: Pubkey,
    pub amount_minor: u64,
    pub status: EscrowStatus,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace)]
pub enum EscrowStatus {
    Accepted,
    Funded,
    InProgress,
    Delivered,
    Disputed,
    DisputeRelease,
    DisputeRefund,
    Released,
    Refunded,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy)]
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

#[error_code]
pub enum EscrowError {
    #[msg("The escrow amount must be greater than zero.")]
    InvalidAmount,
    #[msg("The escrow is not in the required state.")]
    InvalidState,
    #[msg("The signer is not authorized for this action.")]
    Unauthorized,
    #[msg("Partial settlement is not implemented in this MVP.")]
    PartialSettlementNotImplemented,
}
