export type PaymentStatus = 'PENDING' | 'SUCCESS' | 'FAILED';

export interface PaymentMethod {
  methodId: number;
  methodCode: string;
  methodName: string;
  isOnline: boolean;
  isActive: boolean;
}

export interface Payment {
  paymentId: number;
  invoiceId: number;
  methodId: number;
  methodCode: string;
  methodName: string;
  amount: number;
  status: PaymentStatus;
  paidAt: string | null;
  proofUrl: string | null;
  reviewedBy: number | null;
  reviewedAt: string | null;
  reviewNote: string | null;
}
