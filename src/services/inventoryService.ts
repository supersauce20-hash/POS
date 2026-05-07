import { 
  collection, 
  addDoc, 
  updateDoc, 
  deleteDoc, 
  doc, 
  query, 
  where, 
  getDocs, 
  serverTimestamp,
  orderBy,
  onSnapshot,
  deleteField,
  limit
} from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import { Category, Item, Session, OperationType, FirestoreErrorInfo } from '../types';

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  }
  throw new Error(JSON.stringify(errInfo));
}

export const inventoryService = {
  // Categories
  async createCategory(category: Omit<Category, 'id' | 'ownerId' | 'createdAt'>) {
    const userId = auth.currentUser?.uid;
    if (!userId) throw new Error('User must be authenticated');
    
    const path = 'categories';
    try {
      const docRef = await addDoc(collection(db, path), {
        ...category,
        ownerId: userId,
        createdAt: serverTimestamp(),
      });
      return docRef.id;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },

  async updateCategory(categoryId: string, updates: Partial<Omit<Category, 'id' | 'ownerId' | 'createdAt'>>) {
    const path = `categories/${categoryId}`;
    try {
      await updateDoc(doc(db, 'categories', categoryId), updates);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async deleteCategory(categoryId: string) {
    const path = `categories/${categoryId}`;
    try {
      await deleteDoc(doc(db, 'categories', categoryId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  },

  subscribeToCategories(callback: (categories: Category[]) => void) {
    const userId = auth.currentUser?.uid;
    if (!userId) return () => {};

    const q = query(
      collection(db, 'categories'),
      where('ownerId', '==', userId),
      orderBy('createdAt', 'desc')
    );

    return onSnapshot(q, (snapshot) => {
      const categories = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Category[];
      callback(categories);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'categories');
    });
  },

  // Items
  async createItem(item: Omit<Item, 'id' | 'ownerId' | 'createdAt'>) {
    const userId = auth.currentUser?.uid;
    if (!userId) throw new Error('User must be authenticated');

    const path = 'items';
    try {
      const docRef = await addDoc(collection(db, path), {
        ...item,
        ownerId: userId,
        createdAt: serverTimestamp(),
      });
      return docRef.id;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },

  async updateItem(itemId: string, updates: Partial<Omit<Item, 'id' | 'ownerId' | 'createdAt'>>) {
    const path = `items/${itemId}`;
    try {
      await updateDoc(doc(db, 'items', itemId), updates);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async deleteItem(itemId: string) {
    const path = `items/${itemId}`;
    try {
      await deleteDoc(doc(db, 'items', itemId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  },

  subscribeToItems(categoryId: string, callback: (items: Item[]) => void) {
    const userId = auth.currentUser?.uid;
    if (!userId) return () => {};

    const q = query(
      collection(db, 'items'),
      where('categoryId', '==', categoryId),
      where('ownerId', '==', userId),
      orderBy('createdAt', 'desc')
    );

    return onSnapshot(q, (snapshot) => {
      const items = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Item[];
      callback(items);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'items');
    });
  },

  // Sessions (Handshake)
  async createSession(restaurantName: string) {
    const userId = auth.currentUser?.uid;
    if (!userId) throw new Error('User must be authenticated');

    const code = Math.floor(10000 + Math.random() * 90000).toString();
    const path = 'sessions';
    try {
      const docRef = await addDoc(collection(db, path), {
        code,
        cashierId: userId,
        restaurantName,
        status: 'open',
        createdAt: serverTimestamp(),
      });
      return { id: docRef.id, code };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },

  async joinSession(code: string) {
    const userId = auth.currentUser?.uid;
    if (!userId) throw new Error('User must be authenticated');

    const q = query(
      collection(db, 'sessions'),
      where('code', '==', code),
      where('status', '==', 'open'),
      limit(5)
    );

    try {
      const snapshot = await getDocs(q);
      if (snapshot.empty) throw new Error('Invalid or expired session code');

      const sessionDoc = snapshot.docs[0];
      const path = `sessions/${sessionDoc.id}`;
      await updateDoc(doc(db, 'sessions', sessionDoc.id), {
        customerId: userId,
        status: 'joined',
        updatedAt: serverTimestamp(),
      });
      return sessionDoc.id;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'sessions/join-operation');
    }
  },

  subscribeToSession(sessionId: string, callback: (session: Session | null) => void) {
    return onSnapshot(doc(db, 'sessions', sessionId), (snapshot) => {
      if (snapshot.exists()) {
        callback({ id: snapshot.id, ...snapshot.data() } as Session);
      } else {
        callback(null);
      }
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, `sessions/${sessionId}`);
    });
  },

  async updateSessionCart(sessionId: string, cart: Session['cart']) {
    const path = `sessions/${sessionId}`;
    try {
      await updateDoc(doc(db, 'sessions', sessionId), {
        cart,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async updateSessionStatus(sessionId: string, status: Session['status']) {
    const path = `sessions/${sessionId}`;
    try {
      await updateDoc(doc(db, 'sessions', sessionId), {
        status,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async updateSessionCustomerDone(sessionId: string, done: boolean) {
    const path = `sessions/${sessionId}`;
    try {
      await updateDoc(doc(db, 'sessions', sessionId), {
        customerDone: done,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async updateSessionTip(sessionId: string, tipAmount: number) {
    const path = `sessions/${sessionId}`;
    try {
      await updateDoc(doc(db, 'sessions', sessionId), {
        tipAmount,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async updateSessionCash(sessionId: string, cashReceived: number, changeAmount: number) {
    const path = `sessions/${sessionId}`;
    try {
      await updateDoc(doc(db, 'sessions', sessionId), {
        cashReceived,
        changeAmount,
        status: 'change_choice',
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async updateSessionCustomerName(sessionId: string, customerName: string) {
    const path = `sessions/${sessionId}`;
    try {
      await updateDoc(doc(db, 'sessions', sessionId), {
        customerName,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async markOrderPreparing(sessionId: string) {
    const path = `sessions/${sessionId}`;
    try {
      await updateDoc(doc(db, 'sessions', sessionId), {
        orderStatus: 'preparing',
        orderStartTime: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async markOrderCompleted(sessionId: string) {
    const path = `sessions/${sessionId}`;
    try {
      await updateDoc(doc(db, 'sessions', sessionId), {
        orderStatus: 'completed',
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  subscribeToActiveSessions(callback: (sessions: Session[]) => void) {
    const userId = auth.currentUser?.uid;
    if (!userId) return () => {};

    const q = query(
      collection(db, 'sessions'),
      where('cashierId', '==', userId),
      where('status', 'in', ['active', 'paying', 'change_choice', 'returning_change', 'completed']),
      orderBy('createdAt', 'desc')
    );

    return onSnapshot(q, (snapshot) => {
      const sessions = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Session[];
      callback(sessions);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'sessions');
    });
  },

  async updateSessionCustomerId(sessionId: string, customerId: string | null) {
    const path = `sessions/${sessionId}`;
    try {
      await updateDoc(doc(db, 'sessions', sessionId), {
        customerId,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async updateSessionWantsChange(sessionId: string, wantsChange: boolean) {
    const path = `sessions/${sessionId}`;
    try {
      const nextStatus = wantsChange ? 'returning_change' : 'completed';
      await updateDoc(doc(db, 'sessions', sessionId), {
        wantsChange,
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async clearExtraSessionData(sessionId: string) {
    const path = `sessions/${sessionId}`;
    try {
      await updateDoc(doc(db, 'sessions', sessionId), {
        tipAmount: deleteField(),
        customerDone: deleteField(),
        cashReceived: deleteField(),
        changeAmount: deleteField(),
        wantsChange: deleteField(),
        customerId: null,
        cart: [],
        status: 'joined',
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }
};
