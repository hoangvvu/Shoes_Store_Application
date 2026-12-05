export interface PaymentMethodRow {
  methodId: number;
  methodCode: string;
  methodName: string;
  isOnline: boolean;
  isActive: boolean;
}

export interface PaymentRow {
  paymentId: number;
  invoiceId: number;
  methodCode: string;
  methodName: string;
  amount: number;
  status: 'PENDING' | 'SUCCESS' | 'FAILED';
  transactionCode: string | null;
  proofUrl: string | null;
  note: string | null;
  paidAt: Date | null;
  createdAt: Date;
}
