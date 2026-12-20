-- Counter collections use the same immutable payment ledger as UPI.
ALTER TYPE "PaymentMethod" ADD VALUE IF NOT EXISTS 'CASH';
