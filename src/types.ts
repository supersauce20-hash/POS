export interface Category {
  id: string;
  name: string;
  description?: string;
  icon?: string;
  ownerId: string;
  createdAt: any;
}

export interface Item {
  id: string;
  name: string;
  price: number;
  description?: string;
  ownerId: string;
  categoryId: string;
  createdAt: any;
}

export interface Session {
  id: string;
  code: string;
  cashierId: string;
  restaurantName: string;
  customerId?: string;
  status: 'open' | 'joined' | 'active' | 'paying' | 'change_choice' | 'returning_change' | 'completed';
  customerName?: string;
  orderStatus?: 'pending' | 'preparing' | 'completed';
  orderStartTime?: any;
  customerDone?: boolean;
  tipAmount?: number;
  cashReceived?: number;
  changeAmount?: number;
  wantsChange?: boolean;
  cart?: {
    itemId: string;
    name: string;
    price: number;
    quantity: number;
  }[];
  createdAt: any;
  updatedAt?: any;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  }
}
