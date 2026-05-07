import React, { useState, useEffect } from 'react';
import { 
  Plus, 
  Folder, 
  Package, 
  ChevronRight, 
  Search, 
  ArrowLeft,
  Trash2,
  Edit2,
  Settings,
  LogOut,
  X,
  LayoutGrid,
  Info,
  Smartphone,
  CheckCircle2,
  Users,
  CreditCard,
  Printer,
  XCircle,
  Hash,
  Timer,
  Clock
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { auth } from './lib/firebase';
import { 
  signInWithPopup, 
  GoogleAuthProvider, 
  onAuthStateChanged, 
  signOut,
  User
} from 'firebase/auth';
import { inventoryService } from './services/inventoryService';
import { Category, Item, Session } from './types';
import confetti from 'canvas-confetti';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<Category | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalType, setModalType] = useState<'category' | 'item'>('category');
  const [editingItem, setEditingItem] = useState<Category | Item | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [cart, setCart] = useState<{ item: Item, quantity: number }[]>([]);

  // Mode and Handshake State
  const [appMode, setAppMode] = useState<'manager' | 'customer' | null>(null);
  const [currentSession, setCurrentSession] = useState<Session | null>(null);
  const [isSessionModalOpen, setIsSessionModalOpen] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [paymentStep, setPaymentStep] = useState<'idle' | 'charging' | 'paying' | 'completed'>('idle');
  const [error, setError] = useState<{ message: string, details?: any } | null>(null);
  const [itemSearchQuery, setItemSearchQuery] = useState('');
  const [restaurantName, setRestaurantName] = useState('');
  const [isRestaurantModalOpen, setIsRestaurantModalOpen] = useState(false);
  const [isSaveCheckModalOpen, setIsSaveCheckModalOpen] = useState(false);
  const [isLoadCheckModalOpen, setIsLoadCheckModalOpen] = useState(false);
  const [savedRestaurantName, setSavedRestaurantName] = useState<string | null>(null);

  // Tip State (Customer Side)
  const [isTipping, setIsTipping] = useState(false);
  const [customTip, setCustomTip] = useState('');

  const [cashReceivedInput, setCashReceivedInput] = useState('');
  const [allSessions, setAllSessions] = useState<Session[]>([]);
  const [isDashboardOpen, setIsDashboardOpen] = useState(false);
  const [isNameModalOpen, setIsNameModalOpen] = useState(false);
  const [tempCustomerName, setTempCustomerName] = useState('');
  const [isSimulatingProcessing, setIsSimulatingProcessing] = useState(false);
  const [currentTime, setCurrentTime] = useState(new Date());

  const cartTotal = cart.reduce((sum, entry) => sum + (entry.item.price * entry.quantity), 0);
  const sessionTotal = (currentSession?.cart || []).reduce((sum, entry) => sum + (entry.price * entry.quantity), 0);
  const totalWithTip = sessionTotal + (currentSession?.tipAmount || 0);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem('saved_restaurant_name');
    if (saved) setSavedRestaurantName(saved);

  }, [appMode]);

  useEffect(() => {
    if (appMode === 'customer' && joinCode.length === 5 && !joining && !currentSession) {
      handleJoinSession({ preventDefault: () => {} } as any);
    }
  }, [joinCode, appMode, joining, !!currentSession]);

  useEffect(() => {
    return () => {
      if (appMode === 'customer' && currentSession?.id) {
        // Attempt to disconnect cleanly on unmount
        inventoryService.updateSessionCustomerId(currentSession.id, null);
      }
    };
  }, [appMode, currentSession?.id]);

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (user && appMode === 'manager') {
      const unsub = inventoryService.subscribeToActiveSessions(setAllSessions);
      return () => unsub();
    }
  }, [user, appMode]);

  useEffect(() => {
    if (user) {
      const unsub = inventoryService.subscribeToCategories(setCategories);
      return () => unsub();
    }
  }, [user]);

  useEffect(() => {
    if (user && selectedCategory) {
      const unsub = inventoryService.subscribeToItems(selectedCategory.id, setItems);
      return () => unsub();
    } else {
      setItems([]);
    }
  }, [user, selectedCategory]);

  useEffect(() => {
    if (currentSession?.id) {
      const unsub = inventoryService.subscribeToSession(currentSession.id, (session) => {
        if (!session) {
          // Session was deleted or is gone
          if (appMode === 'customer') {
            setCurrentSession(null);
          }
          return;
        }
        // Carry over local restaurant name if missing in session
        if (session && !session.restaurantName && currentSession.restaurantName) {
          session.restaurantName = currentSession.restaurantName;
        }

        // Manager-side: Advance state when tip is received
        if (appMode === 'manager' && paymentStep === 'charging' && session?.tipAmount !== undefined) {
          setPaymentStep('paying');
        }

        // Manager-side: Reset cash input when next customer is ready
        if (appMode === 'manager' && session?.status === 'joined' && currentSession?.status === 'completed') {
          setCashReceivedInput('');
        }

        // Customer-side: Trigger 5s "Communication" when cashier confirms cash
        if (appMode === 'customer' && session?.status === 'change_choice' && currentSession?.status === 'paying') {
           setIsSimulatingProcessing(true);
           setTimeout(() => setIsSimulatingProcessing(false), 5000);
        }

        setCurrentSession(session);
        
        if (session?.status === 'completed' && appMode === 'customer') {
          // Auto-mark customer as done after successful payment - ONLY IF NOT ALREADY DONE
          if (!session.customerDone) {
            inventoryService.updateSessionCustomerDone(session.id, true);
            // CELEBRATION!
            confetti({
              particleCount: 150,
              spread: 70,
              origin: { y: 0.6 },
              colors: ['#4f46e5', '#10b981', '#f59e0b']
            });
          }

          // Order celebration
          if (session.orderStatus === 'completed' && currentSession?.orderStatus !== 'completed') {
            confetti({
              particleCount: 200,
              spread: 100,
              origin: { y: 0.5 },
              colors: ['#ff0000', '#00ff00', '#0000ff']
            });
          }
        } else if (session?.status === 'active' && appMode === 'customer' && session.tipAmount === undefined) {
          setIsTipping(true);
        } else if (session?.status === 'active' && appMode === 'customer' && session.tipAmount !== undefined) {
          setIsTipping(false);
        } else if (session?.status === 'joined' && appMode === 'customer') {
          setPaymentStep('idle');
          setIsTipping(false);
          setCustomTip('');
        }
      });
      return () => unsub();
    }
  }, [currentSession?.id, appMode, paymentStep]);

  const addToCart = async (item: Item) => {
    const newCart = [...cart];
    const existingIndex = newCart.findIndex(i => i.item.id === item.id);
    
    if (existingIndex > -1) {
      newCart[existingIndex] = { ...newCart[existingIndex], quantity: newCart[existingIndex].quantity + 1 };
    } else {
      newCart.push({ item, quantity: 1 });
    }
    
    setCart(newCart);

    setError(null);
    if (appMode === 'manager' && currentSession?.id) {
      try {
        await inventoryService.updateSessionCart(currentSession.id, newCart.map(c => ({
          itemId: c.item.id,
          name: c.item.name,
          price: c.item.price,
          quantity: c.quantity
        })));
      } catch (err: any) {
        handleGenericError(err, 'Failed to update live receipt');
      }
    }
  };

  const handleGenericError = (err: any, label: string) => {
    // Rely exclusively on UI error state
    try {
      const parsedError = JSON.parse(err.message);
      setError({
        message: label,
        details: parsedError
      });
    } catch {
      setError({ message: err.message || label });
    }
  };

  const setNextCustomer = async () => {
    setCart([]);
    setError(null);
    if (appMode === 'manager' && currentSession?.id) {
      try {
        await inventoryService.clearExtraSessionData(currentSession.id);
      } catch (err: any) {
        handleGenericError(err, 'Failed to prepare for next customer');
      }
    }
    setPaymentStep('idle');
    setSelectedCategory(null);
    setIsTipping(false);
    setCustomTip('');
  };

  const clearCart = async () => {
    setCart([]);
    setError(null);
    if (appMode === 'manager' && currentSession?.id) {
      try {
        await inventoryService.updateSessionCart(currentSession.id, []);
        await inventoryService.updateSessionStatus(currentSession.id, 'joined');
      } catch (err: any) {
        handleGenericError(err, 'Failed to clear session');
      }
    }
    setPaymentStep('idle');
    setSelectedCategory(null);
  };

  const handleCharge = async () => {
    if (currentSession?.id && cart.length > 0) {
      setPaymentStep('charging');
      setError(null);
      try {
        await inventoryService.updateSessionStatus(currentSession.id, 'active');
      } catch (err: any) {
        setPaymentStep('idle');
        handleGenericError(err, 'Failed to start charge');
      }
    }
  };

  const handleConfirmCash = async () => {
    if (currentSession?.id) {
      const received = parseFloat(cashReceivedInput);
      if (isNaN(received) || received < totalWithTip) {
        setError({ message: 'Invalid cash amount' });
        return;
      }
      const change = received - totalWithTip;
      try {
        await inventoryService.updateSessionCash(currentSession.id, received, change);
      } catch (err: any) {
        handleGenericError(err, 'Failed to confirm cash');
      }
    }
  };

  const handleReturnChangeDone = async () => {
    if (currentSession?.id) {
      try {
        await inventoryService.updateSessionStatus(currentSession.id, 'completed');
      } catch (err: any) {
        handleGenericError(err, 'Failed to complete transaction');
      }
    }
  };

  const handleTouchToPay = async () => {
    if (currentSession?.id) {
      if (!currentSession.customerName) {
        setIsNameModalOpen(true);
        return;
      }
      
      setPaymentStep('paying');
      setError(null);
      
      // Mark as preparing on the system side
      try {
        await inventoryService.markOrderPreparing(currentSession.id);
      } catch (err: any) {
        handleGenericError(err, 'Failed to update order status');
      }

      // On customer side, clicking "Pay Now" completes the session with a simulated delay
      if (appMode === 'customer') {
        setTimeout(async () => {
          try {
            await inventoryService.updateSessionStatus(currentSession.id, 'completed');
            // Auto-mark as done for the customer view
            await inventoryService.updateSessionCustomerDone(currentSession.id, true);
          } catch (err: any) {
            setPaymentStep('active');
            handleGenericError(err, 'Payment failed to register');
          }
        }, 1500); // 1.5s simulated processing
      }

      // On manager side, handle simulation or manual reconciliation
      if (appMode === 'manager') {
        setTimeout(async () => {
          try {
            await inventoryService.updateSessionStatus(currentSession.id, 'completed');
            setPaymentStep('completed');
          } catch (err: any) {
            setPaymentStep('charging');
            handleGenericError(err, 'Payment Failed');
          }
        }, 1200);
      }
    }
  };

  const handleNameSubmit = async () => {
    if (currentSession?.id && tempCustomerName.trim()) {
      try {
        await inventoryService.updateSessionCustomerName(currentSession.id, tempCustomerName.trim());
        setIsNameModalOpen(false);
        // After name is set, proceed to tipping or pay step
        // We'll let the session observer handle UI updates
      } catch (err: any) {
        handleGenericError(err, 'Failed to save name');
      }
    }
  };

  const handleLogin = async () => {
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
    } catch (error: any) {
      handleGenericError(error, 'Login Failed');
    }
  };

  const handleLogout = () => signOut(auth);

  const openModal = (type: 'category' | 'item', edit: Category | Item | null = null) => {
    setModalType(type);
    setEditingItem(edit);
    setIsModalOpen(true);
  };

  const filteredCategories = categories.filter(c => 
    c.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const filteredItems = items.filter(i => 
    i.name.toLowerCase().includes(itemSearchQuery.toLowerCase()) ||
    (i.description && i.description.toLowerCase().includes(itemSearchQuery.toLowerCase()))
  );

  const getUserInitials = () => {
    if (!user?.displayName) return 'ID';
    return user.displayName.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
  };

  const startCashierSession = async (nameOverride?: string) => {
    const finalName = nameOverride || restaurantName;
    if (!finalName) {
      setIsRestaurantModalOpen(true);
      return;
    }
    setError(null);
    try {
      const session = await inventoryService.createSession(finalName);
      if (session) {
        setCurrentSession({ 
          id: session.id, 
          code: session.code, 
          status: 'open',
          cashierId: user?.uid || '',
          restaurantName: finalName,
          createdAt: new Date()
        });
        setIsSessionModalOpen(true);
      }
    } catch (err: any) {
      handleGenericError(err, 'Failed to create session');
    }
  };

  const handleJoinSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (joinCode.length !== 5) return;
    setJoining(true);
    setError(null);
    try {
      const sessionId = await inventoryService.joinSession(joinCode);
      if (sessionId) {
        setCurrentSession({ 
          id: sessionId, 
          code: joinCode, 
          status: 'joined',
          cashierId: '', 
          createdAt: new Date() 
        });
      }
    } catch (err: any) {
      handleGenericError(err, 'Connection Failed');
    } finally {
      setJoining(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <motion.div 
          animate={{ scale: [1, 1.1, 1], rotate: [0, 5, -5, 0] }}
          transition={{ repeat: Infinity, duration: 2 }}
          className="text-indigo-600"
        >
          <Package size={64} strokeWidth={1.5} />
        </motion.div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F8FAFC] p-6 font-sans">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md bg-white p-10 rounded-[2rem] shadow-2xl shadow-indigo-100 border border-slate-200 text-center"
        >
          <div className="w-20 h-20 bg-indigo-600 rounded-[1.5rem] flex items-center justify-center mx-auto mb-8 shadow-xl shadow-indigo-100">
            <Package className="text-white" size={40} />
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 mb-3">StoreFlow</h1>
          <p className="text-slate-500 mb-10 leading-relaxed">Inventory Manager Setup. Organize folders, track stock, and optimize your business flow.</p>
          <button 
            onClick={handleLogin}
            className="w-full py-4 bg-indigo-600 text-white rounded-2xl font-bold hover:bg-black transition-all transform active:scale-[0.98] flex items-center justify-center gap-3 shadow-lg shadow-indigo-100"
          >
            <img src="https://www.google.com/favicon.ico" className="w-5 h-5 invert" alt="" />
            Sign in with Google
          </button>
        </motion.div>
      </div>
    );
  }

  if (!appMode) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F8FAFC] p-6 font-sans">
        <h2 className="text-xs font-black text-slate-400 uppercase tracking-[0.3em] mb-8">Select Operating Mode</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 w-full max-w-4xl">
          <motion.button
            whileHover={{ y: -8 }}
            onClick={() => {
              setAppMode('manager');
              if (savedRestaurantName) {
                setIsLoadCheckModalOpen(true);
              } else {
                setIsRestaurantModalOpen(true);
              }
            }}
            className="group bg-white p-10 rounded-[2.5rem] shadow-2xl shadow-indigo-100 border border-slate-200 text-center flex flex-col items-center hover:border-indigo-500 transition-all"
          >
            <div className="w-20 h-20 bg-indigo-50 rounded-3xl flex items-center justify-center mb-8 text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white transition-all">
              <LayoutGrid size={40} />
            </div>
            <h3 className="text-2xl font-black text-slate-900 mb-4">Cashier Mode</h3>
            <p className="text-slate-500 font-medium">Manage folders, set prices, and connect with customers.</p>
          </motion.button>

          <motion.button
            whileHover={{ y: -8 }}
            onClick={() => setAppMode('customer')}
            className="group bg-white p-10 rounded-[2.5rem] shadow-2xl shadow-indigo-100 border border-slate-200 text-center flex flex-col items-center hover:border-indigo-500 transition-all"
          >
            <div className="w-20 h-20 bg-slate-50 rounded-3xl flex items-center justify-center mb-8 text-slate-600 group-hover:bg-indigo-600 group-hover:text-white transition-all">
              <Smartphone size={40} />
            </div>
            <h3 className="text-2xl font-black text-slate-900 mb-4">Customer Mode</h3>
            <p className="text-slate-500 font-medium">Join a store session and place orders directly.</p>
          </motion.button>
        </div>
        
        <button onClick={handleLogout} className="mt-12 text-slate-400 font-bold uppercase tracking-widest text-xs hover:text-slate-900 transition-colors">
          Sign Out of Account
        </button>
      </div>
    );
  }

  if (appMode === 'customer') {
    if (!currentSession || currentSession.status === 'open') {
      return (
        <div className="min-h-screen flex flex-col items-center justify-center bg-[#F8FAFC] p-6 font-sans">
          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="w-full max-w-md bg-white p-10 rounded-[2.5rem] shadow-2xl shadow-indigo-100 border border-slate-200 text-center relative"
          >
            <button 
              onClick={() => {
                setAppMode(null);
                localStorage.removeItem('customer_session');
              }}
              className="absolute top-8 left-8 text-slate-400 hover:text-slate-900 p-2 hover:bg-slate-50 rounded-full transition-all"
            >
              <ArrowLeft size={24} />
            </button>
            <div className="w-20 h-20 bg-indigo-600 rounded-[1.5rem] flex items-center justify-center mx-auto mb-8 text-white shadow-xl shadow-indigo-100">
              <Smartphone size={40} />
            </div>
            <h2 className="text-3xl font-black text-slate-900 mb-2">Join Store</h2>
            <p className="text-slate-500 mb-10 font-medium">Enter the 5-digit code displayed on the cashier's screen.</p>
            
            <form onSubmit={handleJoinSession} className="space-y-6">
              <input 
                type="text"
                pattern="\d*"
                inputMode="numeric"
                maxLength={5}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.replace(/\D/g, ''))}
                placeholder="00000"
                className="w-full py-6 bg-slate-50 border-2 border-slate-100 rounded-3xl text-center text-5xl font-black tracking-[0.2em] focus:border-indigo-500 outline-none transition-all placeholder:text-slate-200"
                autoFocus
              />
              <button 
                disabled={joining || joinCode.length !== 5}
                className="w-full py-5 bg-indigo-600 text-white rounded-[1.5rem] font-black uppercase tracking-widest text-sm hover:bg-black transition-all disabled:opacity-50 shadow-xl shadow-indigo-100"
              >
                {joining ? 'Connecting...' : 'Join Session'}
              </button>
            </form>
          </motion.div>
        </div>
      );
    }

    if (
      currentSession.status === 'joined' || 
      currentSession.status === 'active' || 
      currentSession.status === 'paying' || 
      currentSession.status === 'change_choice' || 
      currentSession.status === 'returning_change' || 
      currentSession.status === 'completed'
    ) {
      const sessionCart = currentSession.cart || [];
      const sessionTotal = sessionCart.reduce((a, b) => a + (b.price * b.quantity), 0);

      if (currentSession.customerDone) {
        return (
          <div className={`min-h-screen flex flex-col items-center justify-center p-6 font-sans text-center transition-colors duration-700 ${
            currentSession.orderStatus === 'completed' ? 'bg-indigo-600' : 'bg-green-600'
          }`}>
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="space-y-8"
            >
              <div className="w-24 h-24 bg-white/20 rounded-full flex items-center justify-center mx-auto text-white">
                {currentSession.orderStatus === 'completed' ? <CheckCircle2 size={64} /> : <Clock size={64} className="animate-spin-slow" />}
              </div>
              
              {currentSession.orderStatus === 'completed' ? (
                <>
                  <h3 className="text-5xl lg:text-7xl font-black text-white leading-tight tracking-tighter">
                    CONGRATS!<br />Order is Ready!
                  </h3>
                  <p className="text-white/80 text-xl font-medium max-w-sm mx-auto">
                    Please head over to the pickup counter. Enjoy your meal, <span className="font-black text-white">{currentSession.customerName}</span>!
                  </p>
                </>
              ) : (
                <>
                  <h3 className="text-5xl font-black text-white leading-tight">
                    Thank you, <br />{currentSession.customerName || 'Friend'}!
                  </h3>
                  <p className="text-white/80 text-xl font-medium max-w-sm mx-auto">
                    Payment confirmed. We're preparing your order right now.
                  </p>
                </>
              )}

              <div className="pt-10 flex flex-col items-center gap-4">
                 <div className="px-6 py-2 bg-black/20 rounded-full border border-white/10">
                    <p className="text-white font-black uppercase tracking-[0.5em] text-[10px]">
                      {currentSession.orderStatus === 'preparing' ? 'Preparing Your Order...' : 'Transaction Finalized'}
                    </p>
                 </div>
                 <p className="text-white/40 text-[10px] font-black uppercase tracking-[0.5em]">Terminal will reset shortly</p>
              </div>
            </motion.div>
          </div>
        );
      }

      return (
        <div className={`min-h-screen flex flex-col font-sans overflow-hidden relative transition-colors duration-500 ${
          (currentSession.status === 'active' || currentSession.status === 'paying' || currentSession.status === 'change_choice' || currentSession.status === 'returning_change') ? 'bg-indigo-600' :
          currentSession.status === 'completed' ? 'bg-green-600' : 'bg-slate-50'
        }`}>
          <AnimatePresence>
            {isSimulatingProcessing && (
              <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-[150] bg-indigo-600 flex flex-col items-center justify-center text-white"
              >
                <motion.div
                  animate={{ 
                    scale: [1, 1.2, 1],
                    rotate: [0, 180, 360],
                    borderRadius: ["20%", "50%", "20%"]
                  }}
                  transition={{ 
                    repeat: Infinity, 
                    duration: 2,
                    ease: "easeInOut"
                  }}
                  className="w-40 h-40 bg-white/20 flex items-center justify-center mb-12 shadow-2xl"
                >
                  <Clock size={64} className="text-white animate-pulse" />
                </motion.div>
                <h2 className="text-4xl font-black uppercase tracking-[0.3em] mb-4">Verifying...</h2>
                <p className="text-white/60 font-black uppercase tracking-widest text-xs animate-pulse">Communicating with the secure backend</p>
                
                <div className="mt-12 flex gap-2">
                  {[0, 1, 2].map(i => (
                    <motion.div 
                      key={i}
                      animate={{ scale: [1, 1.5, 1], opacity: [0.3, 1, 0.3] }}
                      transition={{ repeat: Infinity, duration: 1, delay: i * 0.2 }}
                      className="w-3 h-3 bg-white rounded-full"
                    />
                  ))}
                </div>
              </motion.div>
            )}

            {isNameModalOpen && (
               <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-xl flex items-center justify-center p-6"
              >
                <motion.div 
                  initial={{ scale: 0.9, y: 50 }}
                  animate={{ scale: 1, y: 0 }}
                  className="bg-white rounded-[3rem] p-12 max-w-md w-full shadow-2xl"
                >
                  <div className="w-16 h-16 bg-indigo-50 rounded-2xl flex items-center justify-center text-indigo-600 mb-8">
                    <Users size={32} />
                  </div>
                  <h3 className="text-3xl font-black text-slate-900 mb-2">Who's ordering?</h3>
                  <p className="text-slate-500 font-medium mb-8">Give us a name so we can call you when it's ready.</p>
                  
                  <input 
                    type="text"
                    value={tempCustomerName}
                    onChange={(e) => setTempCustomerName(e.target.value)}
                    placeholder="Your Name"
                    className="w-full px-8 py-6 bg-slate-50 border-2 border-slate-100 rounded-2xl text-2xl font-black focus:border-indigo-500 outline-none transition-all placeholder:text-slate-200 mb-8"
                    autoFocus
                  />
                  
                  <button 
                    onClick={handleNameSubmit}
                    disabled={!tempCustomerName.trim()}
                    className="w-full py-5 bg-indigo-600 text-white rounded-2xl font-black uppercase tracking-widest text-sm hover:bg-black transition-all disabled:opacity-50 shadow-xl"
                  >
                    Continue to Payment
                  </button>
                </motion.div>
              </motion.div>
            )}

            {paymentStep === 'paying' && (
              <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-[100] bg-indigo-900/40 backdrop-blur-3xl flex flex-col items-center justify-center text-white"
              >
                <motion.div
                  animate={{ 
                    scale: [1, 1.1, 1],
                    rotate: [0, 180, 360]
                  }}
                  transition={{ 
                    repeat: Infinity, 
                    duration: 3,
                    ease: "easeInOut"
                  }}
                  className="w-32 h-32 border-8 border-white/20 border-t-white rounded-full mb-12 shadow-2xl"
                />
                <h2 className="text-4xl font-black uppercase tracking-[0.2em] animate-pulse">Processing...</h2>
                <p className="mt-4 text-white/60 font-medium tracking-widest text-xs">COMMUNICATING WITH BANK</p>
              </motion.div>
            )}
          </AnimatePresence>

          <header className={`h-20 border-b px-10 flex items-center justify-between z-20 transition-colors duration-500 ${
            (currentSession.status === 'active' || currentSession.status === 'paying' || currentSession.status === 'change_choice' || currentSession.status === 'returning_change') ? 'bg-indigo-700 border-indigo-500 text-white' : 
            currentSession.status === 'completed' ? 'bg-green-600 border-green-500 text-white' : 'bg-white border-slate-100 text-slate-900'
          }`}>
            <div className="flex items-center gap-4">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center shadow-lg transition-colors ${
                currentSession.status === 'joined' ? 'bg-indigo-600 text-white' : 'bg-white text-indigo-600'
              }`}>
                <Package size={24} />
              </div>
              <h1 className="text-2xl font-bold tracking-tight">{currentSession.restaurantName || 'StoreFlow'}</h1>
            </div>
            <button 
              onClick={async () => {
                if (currentSession?.id) {
                   try {
                     await inventoryService.updateSessionCustomerId(currentSession.id, null);
                   } catch (e) {
                     console.error("Failed to disconnect cleanly", e);
                   }
                }
                setCurrentSession(null);
                setJoinCode('');
              }}
              className={`px-6 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${
                currentSession.status === 'joined' ? 'bg-slate-100 text-slate-500 hover:bg-red-50 hover:text-red-500' : 'bg-white/20 text-white hover:bg-white/30'
              }`}
            >
              Exit
            </button>
          </header>

          <main className={`flex-1 flex flex-col lg:flex-row perspective-1000 transition-colors duration-500 ${
            (currentSession.status === 'active' || currentSession.status === 'paying' || currentSession.status === 'change_choice' || currentSession.status === 'returning_change') ? 'bg-indigo-600' : 
            currentSession.status === 'completed' ? 'bg-green-600' : 'bg-white'
          }`}>
            {/* Context Panel */}
            <section className={`lg:w-1/2 p-12 lg:p-20 flex flex-col justify-center transition-colors duration-500 ${
              (currentSession.status === 'active' || currentSession.status === 'paying' || currentSession.status === 'change_choice' || currentSession.status === 'returning_change') ? 'bg-indigo-700/30' : 
              currentSession.status === 'completed' ? 'bg-green-700/30' : 'bg-slate-50/50'
            }`}>
              <motion.div
                initial={{ opacity: 0, x: -30 }}
                animate={{ opacity: 1, x: 0 }}
                className="space-y-8"
              >
                {currentSession.status === 'joined' ? (
                  <motion.div
                    key="joined"
                    initial={{ opacity: 0, x: -30 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 30 }}
                    className="space-y-8"
                  >
                    <h2 className="text-[10px] font-black text-indigo-500 uppercase tracking-[0.4em] font-mono">Customer Mode</h2>
                    <h3 className="text-5xl lg:text-7xl font-black text-slate-900 leading-[1.1] tracking-tight">
                      Order at <span className="text-indigo-600 underline decoration-8 decoration-indigo-100">{currentSession.restaurantName || 'StoreFlow'}.</span>
                    </h3>
                    <p className="text-slate-500 text-xl font-medium max-w-md leading-relaxed">
                      You'll see items appear on your live receipt as they are added by the cashier.
                    </p>
                  </motion.div>
                ) : currentSession.status === 'active' && isTipping ? (
                  <motion.div
                    key="tipping"
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 1.1 }}
                    className="space-y-8"
                  >
                    <h2 className="text-[10px] font-black text-white/60 uppercase tracking-[0.4em] font-mono">Service Support</h2>
                    <h3 className="text-5xl lg:text-7xl font-black text-white leading-[1.1] tracking-tight">
                      Add a <span className="text-white underline decoration-8 decoration-white/20">gratuity?</span>
                    </h3>
                    <div className="pt-8 grid grid-cols-2 gap-4 max-w-sm">
                      {[15, 18, 20].map(percent => (
                        <button 
                          key={percent}
                          onClick={() => {
                            inventoryService.updateSessionTip(currentSession.id, sessionTotal * (percent / 100));
                            setIsTipping(false);
                          }}
                          className="py-4 bg-white/10 hover:bg-white hover:text-indigo-600 border border-white/20 rounded-2xl text-xl font-black transition-all"
                        >
                          {percent}%
                        </button>
                      ))}
                      <button 
                        onClick={() => {
                          inventoryService.updateSessionTip(currentSession.id, 0);
                          setIsTipping(false);
                        }}
                        className="py-4 bg-white/10 hover:bg-white hover:text-indigo-600 border border-white/20 rounded-2xl text-xl font-black transition-all"
                      >
                        No Tip
                      </button>
                      <div className="col-span-2 flex gap-4">
                        <input 
                          type="number"
                          placeholder="Custom Amount"
                          value={customTip}
                          onChange={(e) => setCustomTip(e.target.value)}
                          className="flex-1 px-6 py-4 bg-white/10 border border-white/20 rounded-2xl text-white font-bold outline-none focus:bg-white focus:text-indigo-600 transition-all placeholder:text-white/40"
                        />
                        <button 
                          onClick={() => {
                            const val = parseFloat(customTip);
                            if (!isNaN(val)) {
                              inventoryService.updateSessionTip(currentSession.id, val);
                              setIsTipping(false);
                            }
                          }}
                          className="px-8 py-4 bg-white text-indigo-600 rounded-2xl font-black transition-all active:scale-95"
                        >
                          OK
                        </button>
                      </div>
                    </div>
                  </motion.div>
                ) : currentSession.status === 'active' || currentSession.status === 'paying' ? (
                  <motion.div
                    key="paying"
                    initial={{ opacity: 0, y: 30 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -30 }}
                    className="space-y-8"
                  >
                    <h2 className="text-[10px] font-black text-white/60 uppercase tracking-[0.4em] font-mono">Invoice Ready</h2>
                    <h3 className="text-5xl lg:text-7xl font-black text-white leading-[1.1] tracking-tight">
                      Please <span className="text-white underline decoration-8 decoration-white/20">pay.</span>
                    </h3>
                    <p className="text-white/80 text-xl font-medium max-w-sm mt-6">
                      Please hand <span className="text-white font-black text-2xl">${totalWithTip.toFixed(2)}</span> to the cashier to complete your order.
                    </p>
                  </motion.div>
                ) : currentSession.status === 'change_choice' ? (
                  <motion.div
                    key="change_choice"
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 1.05 }}
                    className="space-y-8"
                  >
                    <h2 className="text-[10px] font-black text-white/60 uppercase tracking-[0.4em] font-mono">Transaction Feedback</h2>
                    <h3 className="text-5xl lg:text-7xl font-black text-white leading-[1.1] tracking-tight">
                      Wait, your <span className="text-white underline decoration-8 decoration-white/20">change?</span>
                    </h3>
                    <p className="text-white/80 text-xl font-medium max-w-sm mt-6 mb-10">
                      You are owed <span className="font-black text-white">${currentSession.changeAmount?.toFixed(2)}</span> back.
                    </p>
                    <div className="flex flex-col gap-4 max-w-xs">
                      <button 
                        onClick={() => inventoryService.updateSessionWantsChange(currentSession.id, true)}
                        className="py-5 bg-white text-indigo-600 rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-black hover:text-white transition-all shadow-xl"
                      >
                        Yes, please
                      </button>
                      <button 
                        onClick={() => inventoryService.updateSessionWantsChange(currentSession.id, false)}
                        className="py-5 bg-white/10 border border-white/20 text-white rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-white/20 transition-all"
                      >
                        You can keep the change
                      </button>
                    </div>
                  </motion.div>
                ) : currentSession.status === 'returning_change' ? (
                  <motion.div
                    key="returning_change"
                    initial={{ opacity: 0, x: 100 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -100 }}
                    className="space-y-8"
                  >
                    <h2 className="text-[10px] font-black text-white/60 uppercase tracking-[0.4em] font-mono">Final Step</h2>
                    <h3 className="text-5xl lg:text-7xl font-black text-white leading-[1.1] tracking-tight">
                      Collecting <span className="text-white underline decoration-8 decoration-white/20">change.</span>
                    </h3>
                    <p className="text-white/80 text-xl font-medium max-w-sm mt-6 mb-12">
                      Once the cashier hands you <span className="font-black text-white">${currentSession.changeAmount?.toFixed(2)}</span> change, please click continue.
                    </p>
                    <button 
                      onClick={async () => {
                        try {
                          await inventoryService.updateSessionStatus(currentSession.id, 'completed');
                          await inventoryService.updateSessionCustomerDone(currentSession.id, true);
                        } catch (err: any) {
                          handleGenericError(err, 'Failed to complete transaction');
                        }
                      }}
                      className="w-full max-w-xs py-6 bg-white text-indigo-600 rounded-3xl font-black uppercase tracking-[0.2em] text-sm hover:scale-105 transition-all shadow-2xl"
                    >
                      Continue
                    </button>
                  </motion.div>
                ) : (
                  <motion.div
                    key="cleared"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="space-y-8"
                  >
                    <h2 className="text-[10px] font-black text-white/60 uppercase tracking-[0.4em] font-mono">Transaction Success</h2>
                    <h3 className="text-5xl lg:text-7xl font-black text-white leading-[1.1] tracking-tight">
                      All <span className="text-white underline decoration-8 decoration-white/20">cleared.</span>
                    </h3>
                    <p className="text-white/80 text-xl font-medium max-w-md leading-relaxed">
                      Thank you for your visit! Have a wonderful day ahead.
                    </p>
                  </motion.div>
                )}
                
                <div className="flex items-center gap-3 pt-6">
                  <div className={`w-2 h-2 rounded-full animate-pulse ${currentSession.status === 'joined' ? 'bg-green-500' : 'bg-white'}`}></div>
                  <span className={`text-[10px] font-black uppercase tracking-widest ${currentSession.status === 'joined' ? 'text-slate-400' : 'text-white/60'}`}>
                    Live Handshake: {currentSession.code}
                  </span>
                </div>
              </motion.div>
            </section>

            {/* Receipt Panel */}
            <section className="lg:w-1/2 p-8 lg:p-20 flex flex-col justify-center">
              <div className={`bg-white rounded-[3rem] shadow-2xl overflow-hidden flex flex-col transition-transform duration-500 ${
                currentSession.status === 'completed' ? 'scale-95 grayscale-[0.5]' : 'scale-100'
              }`}>
                <div className="p-8 border-b border-slate-100 flex items-center justify-between">
                  <h4 className="text-xl font-black text-slate-900 tracking-tight">Live Receipt</h4>
                  <Hash size={18} className="text-slate-300" />
                </div>

                <div className="flex-1 min-h-[300px] max-h-[500px] overflow-y-auto p-8 custom-scrollbar">
                  <AnimatePresence mode="popLayout">
                    {sessionCart.length === 0 ? (
                      <motion.div 
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        className="h-full flex flex-col items-center justify-center text-center p-10 opacity-30"
                      >
                        <Package size={64} className="mb-4" />
                        <p className="text-slate-400 font-bold uppercase tracking-widest text-[10px]">Scanning items...</p>
                      </motion.div>
                    ) : (
                      <div className="space-y-6">
                        {sessionCart.map((item) => (
                          <motion.div
                            key={item.itemId}
                            layout
                            initial={{ opacity: 0, rotateX: 45, y: 50 }}
                            animate={{ opacity: 1, rotateX: 0, y: 0 }}
                            className="flex items-center justify-between"
                          >
                            <div className="flex items-center gap-4">
                              <div className="w-10 h-10 bg-slate-50 rounded-xl flex items-center justify-center text-slate-900 font-black text-sm">
                                {item.quantity}
                              </div>
                              <div>
                                <p className="font-black text-slate-900 text-lg leading-tight">{item.name}</p>
                                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">${item.price.toFixed(2)}/unit</p>
                              </div>
                            </div>
                            <p className="text-2xl font-mono font-black text-slate-900 tracking-tighter">
                              ${(item.price * item.quantity).toFixed(2)}
                            </p>
                          </motion.div>
                        ))}
                      </div>
                    )}
                  </AnimatePresence>
                </div>

                <div className={`p-10 transition-colors duration-500 ${currentSession.status === 'joined' ? 'bg-slate-50' : 'bg-slate-900 text-white'}`}>
                  {currentSession.tipAmount ? (
                    <div className="flex items-center justify-between mb-4 pb-4 border-b border-white/10">
                      <span className="text-[10px] font-black uppercase tracking-widest opacity-40">Tip Added</span>
                      <span className="text-xl font-mono font-black">${currentSession.tipAmount.toFixed(2)}</span>
                    </div>
                  ) : null}
                  <div className="flex items-center justify-between mb-2">
                    <span className={`text-[10px] font-black uppercase tracking-[0.2em] ${currentSession.status === 'joined' ? 'text-slate-400' : 'text-white/40'}`}>Grand Total</span>
                    <span className={`text-[10px] font-black uppercase tracking-[0.2em] ${currentSession.status === 'joined' ? 'text-slate-400' : 'text-white/40'}`}>USD</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className={`text-6xl font-mono font-black tracking-tighter ${currentSession.status === 'joined' ? 'text-slate-900' : 'text-white'}`}>
                      ${totalWithTip.toFixed(2)}
                    </span>
                    {currentSession.status === 'completed' && (
                      <div className="w-14 h-14 bg-green-500 rounded-2xl flex items-center justify-center text-white shadow-lg">
                        <CheckCircle2 size={32} />
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </section>
          </main>

        </div>
      );
    }
  }

  return (
    <div className="h-screen bg-[#F8FAFC] flex flex-col font-sans overflow-hidden">
      {/* Error Overlay */}
      <AnimatePresence>
        {error && (
          <motion.div 
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="fixed top-6 left-1/2 -translate-x-1/2 z-[100] w-full max-w-lg px-6"
          >
            <div className="bg-white border-2 border-red-100 rounded-3xl shadow-2xl p-6 flex items-start gap-4 ring-4 ring-red-50">
              <div className="w-12 h-12 bg-red-50 rounded-2xl flex items-center justify-center text-red-500 shrink-0">
                <XCircle size={28} />
              </div>
              <div className="flex-1 min-w-0">
                <h4 className="font-black text-slate-900 uppercase tracking-widest text-[10px] mb-1">System Error</h4>
                <p className="text-slate-600 font-medium text-sm leading-relaxed mb-3">{error.message}</p>
                {error.details && (
                  <div className="bg-slate-50 rounded-xl p-4 text-[10px] font-mono text-slate-400 break-all overflow-hidden">
                    <p className="font-bold mb-1 text-slate-500">DEBUG INFO:</p>
                    <pre className="whitespace-pre-wrap">{JSON.stringify(error.details, null, 2)}</pre>
                  </div>
                )}
              </div>
              <button 
                onClick={() => setError(null)}
                className="p-2 hover:bg-slate-50 rounded-xl text-slate-300 hover:text-slate-900 transition-all"
              >
                <X size={20} />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top Navigation Bar */}
      <header className="h-16 bg-white border-b border-slate-200 px-8 flex items-center justify-between flex-shrink-0 z-30">
        <div className="flex items-center gap-3">
          <div 
            className="w-8 h-8 bg-indigo-600 rounded-md flex items-center justify-center cursor-pointer"
            onClick={() => {
              setSelectedCategory(null);
              setAppMode(null);
            }}
          >
            <Package size={18} className="text-white" />
          </div>
          <h1 className="text-xl font-bold text-slate-800 tracking-tight">StoreFlow <span className="text-slate-400 font-medium">{appMode === 'manager' ? 'Cashier' : 'Customer'}</span></h1>
        </div>
        
        <div className="flex items-center gap-6">
          {appMode === 'manager' && (
            <div className="flex items-center gap-4">
              {currentSession?.status !== 'open' && !currentSession?.customerId && currentSession ? (
                <div className="flex items-center gap-2 px-4 py-2 bg-red-50 text-red-600 rounded-full text-xs font-black uppercase tracking-widest border border-red-100">
                  <div className="w-2 h-2 rounded-full bg-red-500 animate-pulse"></div>
                  Customer Disconnected
                </div>
              ) : currentSession?.status === 'joined' || (currentSession?.status && currentSession?.status !== 'open') ? (
                <div className="flex items-center gap-2 px-4 py-2 bg-green-50 text-green-600 rounded-full text-xs font-black uppercase tracking-widest border border-green-100">
                  <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></div>
                  Customer Connected
                </div>
              ) : (
                <button 
                  onClick={startCashierSession}
                  className="px-4 py-2 bg-slate-100 text-slate-600 rounded-xl text-xs font-black uppercase tracking-widest hover:bg-indigo-600 hover:text-white transition-all flex items-center gap-2"
                >
                  <Users size={14} />
                  Handshake
                </button>
              )}
            </div>
          )}

          <div className="flex items-center gap-4 border-l border-slate-200 pl-6">
            <div className="text-right hidden sm:block">
              <p className="text-xs font-bold text-slate-500 uppercase tracking-widest leading-none mb-1">User ID</p>
              <p className="text-sm font-bold text-slate-800">{user.displayName?.split(' ')[0] || 'Member'}</p>
            </div>
            <div className="group relative">
              <button 
                onClick={handleLogout}
                className="w-10 h-10 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-600 font-bold hover:bg-indigo-600 hover:text-white transition-all cursor-pointer overflow-hidden avatar-glow transition-all"
                title="Sign out"
              >
                <div className="group-hover:hidden transition-all">{getUserInitials()}</div>
                <LogOut size={16} className="hidden group-hover:block transition-all" />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content Layout */}
      <div className="flex-1 flex overflow-hidden">
        {/* Sidebar: Folders/Categories */}
        <aside className="w-80 bg-slate-50 border-r border-slate-200 p-8 flex flex-col overflow-y-auto hidden md:flex">
          <div className="flex items-center justify-between mb-8">
            <h2 className="text-xs font-black text-slate-400 uppercase tracking-widest text-[10px]">Inventory Folders</h2>
            <button 
              onClick={() => openModal('category')}
              className="p-1.5 hover:bg-indigo-50 rounded-lg text-indigo-600 transition-colors"
              title="New folder"
            >
              <Plus size={20} strokeWidth={2.5} />
            </button>
          </div>
          
          <nav className="flex flex-col gap-3">
            <button 
              onClick={() => setSelectedCategory(null)}
              className={`sidebar-item ${!selectedCategory ? 'sidebar-item-active' : ''}`}
            >
              <LayoutGrid size={18} className={!selectedCategory ? 'text-indigo-500' : 'text-slate-400'} />
              POS Dashboard
            </button>

            <button 
              onClick={() => setIsDashboardOpen(true)}
              className="sidebar-item relative group"
            >
              <Clock size={18} className="text-slate-400 group-hover:text-indigo-500" />
              Live Orders
              {allSessions.filter(s => s.orderStatus !== 'completed').length > 0 && (
                <span className="ml-auto bg-indigo-600 text-white text-[10px] font-black px-2 py-0.5 rounded-full">
                  {allSessions.filter(s => s.orderStatus !== 'completed').length}
                </span>
              )}
            </button>

            {categories.map(category => (
              <button 
                key={category.id}
                onClick={() => setSelectedCategory(category)}
                className={`sidebar-item ${selectedCategory?.id === category.id ? 'sidebar-item-active' : ''}`}
              >
                <Folder size={18} className={selectedCategory?.id === category.id ? 'text-indigo-500' : 'text-slate-400'} />
                <span className="truncate">{category.name}</span>
                {selectedCategory?.id !== category.id && (
                  <span className="ml-auto bg-slate-200 text-slate-500 text-[10px] font-bold px-2 py-0.5 rounded-full">
                    {category.name.length}
                  </span>
                )}
              </button>
            ))}
          </nav>

          <div className="mt-auto p-6 bg-white rounded-2xl border border-dashed border-slate-300 flex flex-col items-center gap-3">
            <div className="w-10 h-10 bg-slate-50 rounded-full flex items-center justify-center">
              <Info size={16} className="text-slate-400" />
            </div>
            <p className="text-[10px] text-slate-400 font-bold uppercase tracking-tight text-center leading-tight">
              Cloud Sync Active<br/>Auto-Saving Changes
            </p>
          </div>
        </aside>

        {/* Main Workspace: Folder Contents or Payment Flow */}
        <main className="flex-1 p-10 flex flex-col overflow-hidden bg-white md:bg-transparent perspective-1000 relative">
          <AnimatePresence>
            {isDashboardOpen && (
               <motion.div 
                initial={{ opacity: 0, x: '100%' }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: '100%' }}
                className="fixed inset-0 z-[100] bg-white flex flex-col"
              >
                <header className="h-24 border-b px-12 flex items-center justify-between bg-slate-900 text-white">
                  <div className="flex items-center gap-6">
                    <button onClick={() => setIsDashboardOpen(false)} className="p-3 hover:bg-white/10 rounded-2xl transition-all">
                      <ArrowLeft size={24} />
                    </button>
                    <div>
                      <h2 className="text-2xl font-black tracking-tight">Order Dashboard</h2>
                      <p className="text-white/40 text-[10px] font-black uppercase tracking-widest">Tracking Live Preparation</p>
                    </div>
                  </div>
                  <div className="flex gap-4">
                    <div className="px-6 py-3 bg-white/10 rounded-xl border border-white/10 flex items-center gap-3">
                      <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                      <span className="text-xs font-black uppercase tracking-widest">{allSessions.filter(s => s.status !== 'completed' || s.orderStatus !== 'completed').length} Active Orders</span>
                    </div>
                  </div>
                </header>

                <main className="flex-1 overflow-y-auto p-12 bg-slate-50">
                  <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-8">
                    {allSessions.map(session => {
                      const waitTimeMs = session.orderStartTime 
                        ? currentTime.getTime() - session.orderStartTime.toDate().getTime()
                        : session.createdAt?.toDate().getTime() 
                        ? currentTime.getTime() - session.createdAt.toDate().getTime()
                        : 0;
                      
                      const waitMinutes = Math.floor(waitTimeMs / 60000);
                      const waitSeconds = Math.floor((waitTimeMs % 60000) / 1000);

                      let colorClass = 'bg-green-500';
                      if (waitMinutes >= 3) colorClass = 'bg-red-500';
                      else if (waitMinutes >= 1) colorClass = 'bg-amber-500';

                      return (
                        <motion.div 
                          key={session.id}
                          layout
                          initial={{ opacity: 0, scale: 0.9 }}
                          animate={{ opacity: 1, scale: 1 }}
                          className="bg-white rounded-[2.5rem] shadow-xl border border-slate-200 overflow-hidden flex flex-col"
                        >
                          <div className="p-8 border-b border-slate-100 flex justify-between items-start">
                            <div>
                              <h4 className="text-2xl font-black text-slate-900 leading-tight">
                                {session.customerName || 'Anonymous Customer'}
                              </h4>
                              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mt-1">
                                Session: {session.code} • ${((session.cart?.reduce((a, b) => a + (b.price * b.quantity), 0) || 0) + (session.tipAmount || 0)).toFixed(2)}
                              </p>
                            </div>
                            <div className={`${colorClass} px-4 py-2 rounded-xl text-white font-mono font-black text-xs flex items-center gap-2`}>
                              <Timer size={14} />
                              {waitMinutes}:{waitSeconds.toString().padStart(2, '0')}
                            </div>
                          </div>

                          <div className="flex-1 p-8 space-y-4">
                            {session.cart?.map((item, idx) => (
                              <div key={idx} className="flex justify-between items-center bg-slate-50 p-4 rounded-2xl">
                                <div className="flex items-center gap-4">
                                  <span className="w-8 h-8 bg-white border border-slate-200 rounded-lg flex items-center justify-center font-black text-xs">
                                    {item.quantity}
                                  </span>
                                  <span className="font-bold text-slate-800">{item.name}</span>
                                </div>
                              </div>
                            ))}
                          </div>

                          <div className="p-8 bg-slate-50/50 border-t border-slate-100 flex gap-4">
                             {session.orderStatus !== 'preparing' && session.orderStatus !== 'completed' ? (
                               <button 
                                onClick={() => inventoryService.markOrderPreparing(session.id)}
                                className="flex-1 py-4 bg-indigo-600 text-white rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-black transition-all"
                               >
                                 Start Preparing
                               </button>
                             ) : session.orderStatus === 'preparing' ? (
                               <button 
                                onClick={() => {
                                  inventoryService.markOrderCompleted(session.id);
                                  confetti({
                                    particleCount: 100,
                                    spread: 70,
                                    origin: { y: 0.6 }
                                  });
                                }}
                                className="flex-1 py-4 bg-green-600 text-white rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-black transition-all animate-pulse"
                               >
                                 Complete Order
                               </button>
                             ) : session.orderStatus === 'completed' ? (
                               <div className="flex flex-col flex-1 gap-2">
                                 <div className="py-4 bg-green-50 text-green-600 rounded-2xl font-black uppercase tracking-widest text-[10px] text-center border border-green-100 flex items-center justify-center gap-2">
                                   <CheckCircle2 size={14} />
                                   Ready to Serve
                                 </div>
                                 <button 
                                  onClick={() => inventoryService.updateSessionStatus(session.id, 'joined')}
                                  className="w-full py-2 text-slate-400 hover:text-slate-900 font-black uppercase tracking-widest text-[8px] transition-all"
                                 >
                                   Reset Session for Next
                                 </button>
                               </div>
                             ) : (
                               <div className="flex-1 py-4 bg-green-50 text-green-600 rounded-2xl font-black uppercase tracking-widest text-[10px] text-center border border-green-100 flex items-center justify-center gap-2">
                                 <CheckCircle2 size={14} />
                                 Order System Ready
                               </div>
                             )}
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>
                </main>
              </motion.div>
            )}

            {(currentSession?.status === 'active' || currentSession?.status === 'paying' || currentSession?.status === 'change_choice' || currentSession?.status === 'returning_change' || currentSession?.status === 'completed') && (
              <motion.div 
                initial={{ opacity: 0, y: 100 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 100 }}
                className="absolute inset-0 z-40 bg-white/95 backdrop-blur-xl p-12 flex flex-col items-center justify-center text-center"
              >
                {currentSession.status === 'active' && currentSession.tipAmount === undefined ? (
                  <div className="space-y-8">
                    <div className="w-24 h-24 bg-amber-50 text-amber-500 rounded-[2rem] flex items-center justify-center mx-auto animate-bounce">
                      <CreditCard size={48} />
                    </div>
                    <h3 className="text-4xl font-black text-slate-900 uppercase tracking-widest leading-tight">Waiting for customer<br/>to select tip...</h3>
                    <p className="text-slate-500 font-medium">The customer is currently viewing the tip selection screen.</p>
                  </div>
                ) : (currentSession.status === 'active' || currentSession.status === 'paying') ? (
                  <div className="w-full max-w-xl space-y-12">
                     <div className="text-center">
                        <h2 className="text-xs font-black text-indigo-500 uppercase tracking-[0.4em] mb-4">Payment Handshake</h2>
                        <h3 className="text-5xl font-black text-slate-900 tracking-tight">Confirm Cash Received</h3>
                     </div>

                     <div className="bg-slate-50 rounded-[3rem] p-12 space-y-8 border-2 border-slate-100">
                        <div className="flex justify-between items-center text-slate-400 font-black uppercase tracking-widest text-[10px]">
                           <span>Amount Owed</span>
                           <span>Grand Total</span>
                        </div>
                        <div className="text-7xl font-mono font-black text-slate-900 tracking-tighter">
                           ${totalWithTip.toFixed(2)}
                        </div>
                        
                        <div className="pt-8 border-t border-slate-200">
                           <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest text-left mb-4">How much did they give you?</label>
                           <div className="relative">
                              <span className="absolute left-8 top-1/2 -translate-y-1/2 text-4xl font-black text-slate-300">$</span>
                              <input 
                                type="number"
                                step="0.01"
                                value={cashReceivedInput}
                                onChange={(e) => setCashReceivedInput(e.target.value)}
                                placeholder="0.00"
                                className="w-full pl-16 pr-8 py-8 bg-white border-2 border-slate-200 rounded-3xl text-5xl font-mono font-black focus:border-indigo-500 outline-none transition-all shadow-inner"
                                autoFocus
                              />
                           </div>
                        </div>
                     </div>

                     <button 
                        onClick={handleConfirmCash}
                        disabled={!cashReceivedInput || parseFloat(cashReceivedInput) < totalWithTip}
                        className="w-full py-8 bg-indigo-600 text-white rounded-3xl font-black uppercase tracking-[0.3em] text-sm hover:bg-black transition-all shadow-2xl shadow-indigo-100 disabled:opacity-30"
                     >
                        Confirm & Calculate Change
                     </button>
                  </div>
                ) : currentSession.status === 'change_choice' ? (
                  <div className="space-y-8">
                    <div className="w-24 h-24 bg-indigo-50 text-indigo-600 rounded-[2rem] flex items-center justify-center mx-auto animate-pulse">
                      <Users size={48} />
                    </div>
                    <h3 className="text-4xl font-black text-slate-900 uppercase tracking-widest leading-tight">Customer is choosing<br/>change preference...</h3>
                    <p className="text-slate-500 font-medium">Wait until they select if they want their ${currentSession.changeAmount?.toFixed(2)} back.</p>
                  </div>
                ) : currentSession.status === 'returning_change' ? (
                  <div className="w-full max-w-xl space-y-12">
                     <div className="text-center">
                        <h2 className="text-xs font-black text-green-600 uppercase tracking-[0.4em] mb-4">Action Required</h2>
                        <h3 className="text-5xl font-black text-slate-900 tracking-tight text-center">Return Change</h3>
                     </div>

                     <div className="bg-green-50 rounded-[3rem] p-16 text-center border-2 border-green-100">
                        <p className="text-[10px] font-black text-green-600 uppercase tracking-widest mb-4">Give to Customer</p>
                        <div className="text-8xl font-mono font-black text-green-700 tracking-tighter">
                           ${currentSession.changeAmount?.toFixed(2)}
                        </div>
                     </div>

                     <button 
                        onClick={handleReturnChangeDone}
                        className="w-full py-8 bg-slate-900 text-white rounded-3xl font-black uppercase tracking-[0.3em] text-sm hover:bg-indigo-600 transition-all shadow-2xl"
                     >
                        Handed Over, Done
                     </button>
                  </div>
                ) : currentSession.status === 'completed' ? (
                  <div className="w-full max-w-xl space-y-12">
                     <div className="text-center">
                        <CheckCircle2 size={96} className="text-green-500 mx-auto mb-8" />
                        <h3 className="text-5xl font-black text-slate-900 tracking-tight">Success!</h3>
                        {currentSession.wantsChange === false && (
                           <div className="mt-8 bg-indigo-50 text-indigo-700 py-6 px-10 rounded-[2rem] border-2 border-indigo-100 font-black uppercase tracking-widest">
                             They told you to keep the change! 🎁
                           </div>
                        )}
                     </div>

                     <button 
                        onClick={setNextCustomer}
                        className="w-full py-8 bg-indigo-600 text-white rounded-3xl font-black uppercase tracking-[0.3em] text-sm hover:bg-black transition-all shadow-2xl"
                     >
                        Start Next Customer
                     </button>
                  </div>
                ) : null}
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence mode="wait">
            {!selectedCategory ? (
              <motion.div 
                key="dashboard"
                initial={{ opacity: 0, rotateX: 15, z: -100 }}
                animate={{ opacity: 1, rotateX: 0, z: 0 }}
                exit={{ opacity: 0, rotateX: -15, z: -100 }}
                transition={{ duration: 0.4, ease: "easeOut" }}
                className="flex-1 flex flex-col"
              >
                <div className="flex items-center justify-between mb-10">
                  <div>
                    <h2 className="text-xs font-black text-slate-400 uppercase tracking-[0.2em] mb-2 font-mono">Operations</h2>
                    <h2 className="text-4xl font-black text-slate-900 tracking-tight">Folder Grid</h2>
                  </div>
                  <button onClick={() => openModal('category')} className="btn-primary">
                    <Plus size={20} strokeWidth={3} />
                    Setup Folder
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
                  {categories.length === 0 ? (
                    <div className="col-span-full py-32 text-center flex flex-col items-center">
                      <div className="w-20 h-20 bg-slate-100 rounded-[1.5rem] flex items-center justify-center mb-6 text-slate-300">
                        <Folder size={40} />
                      </div>
                      <p className="text-slate-400 font-medium text-lg">Inventory is empty.</p>
                      <button 
                        onClick={() => openModal('category')}
                        className="mt-6 text-indigo-600 font-bold hover:underline"
                      >
                        Create Folder
                      </button>
                    </div>
                  ) : (
                    categories.map(category => (
                      <motion.div 
                        key={category.id}
                        whileHover={{ y: -10, rotate: 0.5 }}
                        whileTap={{ scale: 0.98 }}
                        className="bg-white p-8 rounded-[2rem] shadow-xl shadow-slate-100 border border-slate-200 group cursor-pointer hover:border-indigo-500 transition-all flex flex-col items-center text-center relative"
                        onClick={() => setSelectedCategory(category)}
                      >
                        <button 
                          onClick={(e) => {
                            e.stopPropagation();
                            openModal('category', category);
                          }}
                          className="absolute top-6 right-6 p-2 text-slate-300 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl transition-all opacity-0 group-hover:opacity-100"
                        >
                          <Settings size={18} />
                        </button>
                        <div className="w-20 h-20 bg-indigo-50 rounded-3xl flex items-center justify-center text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white transition-all transform group-hover:scale-110 mb-6">
                          <Folder size={40} strokeWidth={1.5} />
                        </div>
                        <h3 className="text-2xl font-black text-slate-900 leading-tight mb-2 font-sans">{category.name}</h3>
                        <p className="text-slate-400 text-xs font-bold uppercase tracking-widest">Open Menu</p>
                      </motion.div>
                    ))
                  )}
                </div>
              </motion.div>
            ) : (
              <motion.div 
                key="items"
                initial={{ opacity: 0, rotateY: -15, x: 100 }}
                animate={{ opacity: 1, rotateY: 0, x: 0 }}
                exit={{ opacity: 0, rotateY: 15, x: -100 }}
                transition={{ duration: 0.4, ease: "easeOut" }}
                className="flex-1 flex flex-col"
              >
                <div className="flex items-center justify-between mb-10">
                  <div className="flex flex-col md:flex-row md:items-center gap-6 flex-1">
                    <button 
                      onClick={() => setSelectedCategory(null)}
                      className="w-14 h-14 bg-slate-100 rounded-2xl flex items-center justify-center text-slate-400 hover:bg-slate-900 hover:text-white transition-all shadow-sm shrink-0"
                    >
                      <ArrowLeft size={24} strokeWidth={3} />
                    </button>
                    <div className="shrink-0">
                      <h2 className="text-xs font-black text-indigo-500 uppercase tracking-[0.2em] mb-1 font-mono">{selectedCategory.name}</h2>
                      <h2 className="text-4xl font-black text-slate-900 tracking-tight font-sans">Select Items</h2>
                    </div>
                    {/* SURPRISE QOL FEATURE: Instant Item Search */}
                    <div className="flex-1 max-w-md relative group">
                      <Search size={20} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-indigo-600 transition-colors" />
                      <input 
                        type="text"
                        placeholder={`Search in ${selectedCategory.name}...`}
                        value={itemSearchQuery}
                        onChange={(e) => setItemSearchQuery(e.target.value)}
                        className="w-full pl-12 pr-6 py-4 bg-slate-50 border-2 border-transparent rounded-[1.25rem] font-bold focus:bg-white focus:border-indigo-100 outline-none transition-all"
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-3 ml-6">
                    <button 
                      onClick={() => openModal('item')}
                      className="w-14 h-14 bg-indigo-600 text-white rounded-2xl flex items-center justify-center hover:bg-black transition-all shadow-lg shadow-indigo-100"
                    >
                      <Plus size={24} />
                    </button>
                    <button 
                      onClick={() => openModal('category', selectedCategory)} 
                      className="p-3 bg-slate-100 text-slate-400 rounded-xl hover:text-slate-900 transition-colors"
                      title="Folder Settings"
                    >
                      <Settings size={24} />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 overflow-y-auto pr-4 custom-scrollbar flex-1 pb-32">
                  {items.length === 0 ? (
                    <div className="col-span-full border-2 border-dashed border-slate-200 py-32 rounded-[2rem] flex flex-col items-center justify-center bg-slate-50/50">
                      <Package size={48} className="text-slate-200 mb-4" />
                      <p className="text-slate-400 font-bold uppercase tracking-widest text-sm">Folder is Empty</p>
                      <button 
                        onClick={() => openModal('item')}
                        className="mt-4 text-indigo-600 font-bold hover:underline"
                      >
                        Add your first item
                      </button>
                    </div>
                  ) : (
                    items.map((item, index) => (
                      <motion.div 
                        key={item.id}
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        className="bg-white border-2 border-slate-100 p-8 rounded-[1.5rem] shadow-sm flex items-center justify-between group hover:border-indigo-500 cursor-pointer transition-all relative overflow-hidden"
                        onClick={() => addToCart(item)}
                      >
                        <div className="flex items-center gap-6">
                          <div className="w-14 h-14 rounded-2xl flex items-center justify-center bg-indigo-50 text-indigo-500 group-hover:bg-indigo-600 group-hover:text-white transition-all">
                            <Plus size={24} strokeWidth={3} />
                          </div>
                          <div>
                            <p className="font-black text-slate-900 text-2xl tracking-tight leading-none mb-1 font-sans">{item.name}</p>
                            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{item.description || 'Standard Entry'}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-6">
                          <div className="text-right">
                            <p className="text-3xl font-mono font-black text-slate-900 tracking-tighter">${item.price.toFixed(2)}</p>
                          </div>
                          <button 
                            onClick={(e) => {
                              e.stopPropagation();
                              openModal('item', item);
                            }}
                            className="p-3 text-slate-300 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl transition-all opacity-0 group-hover:opacity-100"
                          >
                            <Edit2 size={20} />
                          </button>
                        </div>
                      </motion.div>
                    ))
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* POS Footer (Cart Summary) */}
          <div className="absolute bottom-0 left-0 right-0 p-8 bg-white/80 backdrop-blur-xl border-t border-slate-200 flex items-center justify-between z-20">
            <div className="flex items-center gap-10">
              <div className="flex flex-col">
                <span className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-1">Items in Cart</span>
                <span className="text-2xl font-black text-slate-900">{cart.reduce((a, b) => a + b.quantity, 0)} Units</span>
              </div>
              <div className="h-10 w-px bg-slate-200" />
              <div className="flex flex-col">
                <span className="text-[10px] font-black text-indigo-500 uppercase tracking-[0.2em] mb-1">Grand Total</span>
                <span className="text-3xl font-mono font-black text-slate-900 tracking-tighter">${cartTotal.toFixed(2)}</span>
              </div>
            </div>
            <div className="flex gap-4">
              {currentSession?.status === 'completed' ? (
                 <button 
                  onClick={setNextCustomer}
                  className="px-10 py-4 bg-slate-900 text-white rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-indigo-600 transition-all flex items-center gap-3 shadow-xl shadow-indigo-100"
                >
                  <Users size={18} />
                  Next Customer
                </button>
              ) : (
                <>
                  <button 
                    onClick={clearCart}
                    disabled={cart.length === 0 || currentSession?.status === 'active'}
                    className="px-8 py-4 text-slate-400 font-black uppercase tracking-widest text-[10px] hover:text-red-500 transition-all disabled:opacity-30"
                  >
                    Clear Order
                  </button>
                  <button 
                    onClick={paymentStep === 'paying' ? handleTouchToPay : handleCharge}
                    disabled={cart.length === 0 || (paymentStep === 'charging' && !currentSession?.tipAmount)}
                    className={`px-10 py-4 rounded-2xl font-black uppercase tracking-widest text-xs transition-all flex items-center gap-3 shadow-xl ${
                      paymentStep === 'paying'
                        ? 'bg-green-600 text-white hover:bg-black shadow-green-100'
                        : paymentStep === 'charging'
                        ? 'bg-amber-500 text-white shadow-amber-100' 
                        : 'bg-indigo-600 text-white hover:bg-black shadow-indigo-100 disabled:bg-slate-200 disabled:shadow-none'
                    }`}
                  >
                    {paymentStep === 'paying' ? (
                      <>
                        <CreditCard size={18} />
                        Confirm ${totalWithTip.toFixed(2)}
                      </>
                    ) : paymentStep === 'charging' ? (
                      <>
                        <div className="w-5 h-5 border-4 border-white/30 border-t-white rounded-full animate-spin" />
                        Awaiting Tip...
                      </>
                    ) : (
                      <>
                        <CreditCard size={18} />
                        Charge ${cartTotal.toFixed(2)}
                      </>
                    )}
                  </button>
                </>
              )}
            </div>
          </div>
        </main>
      </div>

      {/* Modals */}
      <AnimatePresence>
        {isRestaurantModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsRestaurantModalOpen(false)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-md"
            />
            <motion.div 
              initial={{ scale: 0.9, opacity: 0, y: 30 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 30 }}
              className="relative w-full max-w-md bg-white rounded-[2.5rem] shadow-2xl p-10 text-center"
            >
              <div className="w-20 h-20 bg-indigo-50 rounded-3xl flex items-center justify-center mx-auto mb-8 text-indigo-600">
                <LayoutGrid size={40} />
              </div>
              <h3 className="text-2xl font-black text-slate-900 mb-2">Configure Terminal</h3>
              <p className="text-slate-500 mb-10 font-medium">Enter your restaurant or store name to be displayed on customer screens.</p>
              
              <form onSubmit={(e) => {
                e.preventDefault();
                setIsRestaurantModalOpen(false);
                setIsSaveCheckModalOpen(true);
              }} className="space-y-6">
                <input 
                  type="text"
                  required
                  value={restaurantName}
                  onChange={(e) => setRestaurantName(e.target.value)}
                  placeholder="Restaurant Name"
                  className="w-full px-6 py-4 bg-slate-50 border-2 border-slate-100 rounded-2xl text-center text-xl font-bold focus:border-indigo-500 outline-none transition-all"
                  autoFocus
                />
                <button 
                  type="submit"
                  className="w-full py-5 bg-indigo-600 text-white rounded-[1.5rem] font-black uppercase tracking-widest text-sm hover:bg-black transition-all shadow-xl shadow-indigo-100"
                >
                  Start Terminal
                </button>
              </form>
            </motion.div>
          </div>
        )}

        {isSaveCheckModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-slate-900/40 backdrop-blur-sm">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="bg-white rounded-[2.5rem] shadow-2xl p-10 max-w-sm w-full text-center"
            >
              <h3 className="text-2xl font-black mb-4 text-slate-900">Save this name?</h3>
              <p className="text-slate-500 mb-8">Would you like to remember "{restaurantName}" for next time?</p>
              <div className="grid grid-cols-2 gap-4">
                <button 
                  onClick={() => {
                    localStorage.setItem('saved_restaurant_name', restaurantName);
                    setSavedRestaurantName(restaurantName);
                    setIsSaveCheckModalOpen(false);
                    startCashierSession(restaurantName);
                  }}
                  className="py-4 bg-indigo-600 text-white rounded-2xl font-bold hover:bg-black transition-all"
                >
                  Yes, Save
                </button>
                <button 
                  onClick={() => {
                    setIsSaveCheckModalOpen(false);
                    startCashierSession(restaurantName);
                  }}
                  className="py-4 bg-slate-100 text-slate-600 rounded-2xl font-bold hover:bg-slate-200 transition-all"
                >
                  Just Now
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {isLoadCheckModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-slate-900/40 backdrop-blur-sm">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="bg-white rounded-[2.5rem] shadow-2xl p-10 max-w-sm w-full text-center"
            >
              <h3 className="text-2xl font-black mb-4 text-slate-900">Welcome Back</h3>
              <p className="text-slate-500 mb-8">Use the saved name "{savedRestaurantName}" for this terminal?</p>
              <div className="grid grid-cols-2 gap-4">
                <button 
                  onClick={() => {
                    if (savedRestaurantName) {
                      setRestaurantName(savedRestaurantName);
                      setIsLoadCheckModalOpen(false);
                      startCashierSession(savedRestaurantName);
                    }
                  }}
                  className="py-4 bg-indigo-600 text-white rounded-2xl font-bold hover:bg-black transition-all"
                >
                  Yes, Use It
                </button>
                <button 
                  onClick={() => {
                    setRestaurantName('');
                    setIsLoadCheckModalOpen(false);
                    setIsRestaurantModalOpen(true);
                  }}
                  className="py-4 bg-slate-100 text-slate-600 rounded-2xl font-bold hover:bg-slate-200 transition-all"
                >
                  No, New Name
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {isSessionModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsSessionModalOpen(false)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-md"
            />
            <motion.div 
              initial={{ scale: 0.9, opacity: 0, y: 30 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 30 }}
              className="relative w-full max-w-md bg-white rounded-[2.5rem] shadow-2xl p-10 text-center"
            >
              <div className="w-20 h-20 bg-indigo-50 rounded-3xl flex items-center justify-center mx-auto mb-8 text-indigo-600">
                <Users size={40} />
              </div>
              <h3 className="text-2xl font-black text-slate-900 mb-2">Connect Customer</h3>
              <p className="text-slate-500 mb-10 font-medium">Have the customer enter this code on their device to sync.</p>
              
              <div className="bg-slate-50 border-2 border-slate-100 rounded-3xl p-8 mb-10">
                <p className="text-6xl font-black tracking-[0.3em] text-indigo-600 font-mono">{currentSession?.code}</p>
              </div>

              {currentSession?.status === 'joined' ? (
                <div className="space-y-6">
                  <div className="flex items-center justify-center gap-2 text-green-600 font-black uppercase tracking-widest text-sm">
                    <CheckCircle2 size={20} />
                    Connected Successfully
                  </div>
                  <button 
                    onClick={() => setIsSessionModalOpen(false)}
                    className="w-full py-4 bg-slate-900 text-white rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-black transition-all"
                  >
                    Open Manager
                  </button>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-4">
                  <div className="flex items-center gap-2 text-slate-400 font-black uppercase tracking-[0.2em] text-[10px]">
                    <div className="w-1.5 h-1.5 rounded-full bg-slate-300 animate-pulse"></div>
                    Waiting for customer...
                  </div>
                  <button 
                    onClick={() => setIsSessionModalOpen(false)}
                    className="text-slate-400 hover:text-slate-900 font-bold text-xs"
                  >
                    Cancel Connection
                  </button>
                </div>
              )}
            </motion.div>
          </div>
        )}

        {isModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsModalOpen(false)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-md"
            />
            <motion.div 
              initial={{ scale: 0.9, opacity: 0, y: 30 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 30 }}
              className="relative w-full max-w-xl bg-white rounded-[2.5rem] shadow-[0_32px_64px_-16px_rgba(0,0,0,0.2)] overflow-hidden border border-slate-200"
            >
              <form 
                onSubmit={async (e) => {
                  e.preventDefault();
                  const formData = new FormData(e.currentTarget);
                  const data = Object.fromEntries(formData);
                  setError(null);
                  
                  try {
                    if (modalType === 'category') {
                      if (editingItem) {
                        await inventoryService.updateCategory(editingItem.id, {
                          name: data.name as string,
                          description: data.description as string,
                        });
                      } else {
                        await inventoryService.createCategory({
                          name: data.name as string,
                          description: data.description as string,
                        });
                      }
                    } else {
                      if (editingItem) {
                        await inventoryService.updateItem(editingItem.id, {
                          name: data.name as string,
                          price: parseFloat(data.price as string),
                          description: data.description as string,
                        });
                      } else if (selectedCategory) {
                        await inventoryService.createItem({
                          name: data.name as string,
                          price: parseFloat(data.price as string),
                          description: data.description as string,
                          categoryId: selectedCategory.id,
                        });
                      }
                    }
                    setIsModalOpen(false);
                  } catch (err: any) {
                    handleGenericError(err, 'Save Failed');
                  }
                }}
              >
                <div className="px-10 py-8 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-black text-indigo-500 uppercase tracking-[0.2em] mb-1 font-mono">
                      {editingItem ? 'Update' : 'Setup'}
                    </p>
                    <h3 className="text-2xl font-black text-slate-900 tracking-tight">
                      {modalType === 'category' ? 'Inventory Folder' : 'Product Item'}
                    </h3>
                  </div>
                  <button 
                    type="button" 
                    onClick={() => setIsModalOpen(false)}
                    className="w-10 h-10 flex items-center justify-center hover:bg-white rounded-full shadow-sm text-slate-400 hover:text-slate-900 transition-all"
                  >
                    <X size={20} strokeWidth={3} />
                  </button>
                </div>
                
                <div className="p-10 space-y-8">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-2">
                      <div className="w-1.5 h-1.5 rounded-full bg-indigo-500"></div>
                      Display Name
                    </label>
                    <input 
                      name="name"
                      required
                      defaultValue={editingItem?.name || ''}
                      placeholder={modalType === 'category' ? 'e.g. Beverages' : 'e.g. Mineral Water 500ml'}
                      className="w-full px-6 py-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-4 focus:ring-indigo-50 focus:border-indigo-400 outline-none transition-all text-xl font-bold tracking-tight"
                      autoFocus
                    />
                  </div>

                  {modalType === 'item' && (
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-2">
                        <div className="w-1.5 h-1.5 rounded-full bg-indigo-500"></div>
                        Price Configuration (USD)
                      </label>
                      <div className="relative">
                        <span className="absolute left-6 top-1/2 -translate-y-1/2 font-bold text-slate-400">$</span>
                        <input 
                          name="price"
                          type="number"
                          step="0.01"
                          required
                          defaultValue={(editingItem as Item)?.price || ''}
                          placeholder="0.00"
                          className="w-full pl-10 pr-6 py-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-4 focus:ring-indigo-50 focus:border-indigo-400 outline-none transition-all font-mono font-bold text-xl"
                        />
                      </div>
                    </div>
                  )}
                  
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-2">
                      <div className="w-1.5 h-1.5 rounded-full bg-indigo-500"></div>
                      Detailed Description
                    </label>
                    <textarea 
                      name="description"
                      rows={3}
                      defaultValue={editingItem?.description || ''}
                      placeholder="Add specific details for this entry..."
                      className="w-full px-6 py-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-4 focus:ring-indigo-50 focus:border-indigo-400 outline-none transition-all resize-none font-medium text-slate-600"
                    />
                  </div>
                </div>

                <div className="px-10 py-8 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-4">
                  {editingItem ? (
                    <div className="flex items-center gap-3">
                      <button 
                        type="button" 
                        onClick={async () => {
                          if (confirm('Are you sure you want to delete this?')) {
                            setError(null);
                            try {
                              if (modalType === 'category') {
                                await inventoryService.deleteCategory(editingItem.id);
                                if (selectedCategory?.id === editingItem.id) setSelectedCategory(null);
                              } else {
                                await inventoryService.deleteItem(editingItem.id);
                              }
                              setIsModalOpen(false);
                            } catch (err: any) {
                              handleGenericError(err, 'Deletion Failed');
                            }
                          }
                        }}
                        className="p-4 bg-red-50 text-red-500 rounded-2xl hover:bg-red-500 hover:text-white transition-all flex items-center gap-2 font-bold"
                      >
                        <Trash2 size={20} />
                        Delete
                      </button>
                    </div>
                  ) : <div />}
                  <button 
                    type="submit"
                    className="px-10 py-4 bg-indigo-600 text-white rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-black transition-all shadow-xl shadow-indigo-100"
                  >
                    {editingItem ? 'Save Changes' : `Create ${modalType === 'category' ? 'Folder' : 'Item'}`}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
