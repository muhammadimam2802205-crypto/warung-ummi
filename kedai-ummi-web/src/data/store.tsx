import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { seedData } from "./seed";
import type {
  CartLine,
  CheckoutInput,
  Order,
  OrderStatus,
  PaymentStatus,
  StoreData,
  StoreSettings,
  User,
} from "./types";
import { buildOrderCode, cartSubtotal } from "./utils";

const STORAGE_KEY = "kedai-ummi-web-v1";

const newId = (prefix: string) =>
  `${prefix}-${
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`
  }`;

function loadStore(): StoreData {
  if (typeof window === "undefined") return structuredClone(seedData);
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(seedData);
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    if (!parsed || parsed.version !== seedData.version) {
      return structuredClone(seedData);
    }
    return { ...structuredClone(seedData), ...parsed } as StoreData;
  } catch {
    return structuredClone(seedData);
  }
}

interface AuthResult {
  ok: boolean;
  error?: string;
  user?: User;
}

interface StoreContextValue {
  data: StoreData;
  currentUser: User | null;
  cartCount: number;
  cartSubtotalValue: number;
  login: (email: string, password: string) => AuthResult;
  logout: () => void;
  register: (input: {
    name: string;
    email: string;
    phone: string;
    password: string;
  }) => AuthResult;
  addToCart: (line: Omit<CartLine, "id">) => void;
  updateQty: (lineId: string, qty: number) => void;
  removeLine: (lineId: string) => void;
  clearCart: () => void;
  placeOrder: (input: CheckoutInput) => Order;
  updateOrderStatus: (orderId: string, status: OrderStatus) => void;
  setPaymentStatus: (orderId: string, status: PaymentStatus) => void;
  toggleStoreOpen: () => void;
  toggleProductAvailability: (productId: string) => void;
  updateSettings: (patch: Partial<StoreSettings>) => void;
  updateProfile: (patch: { name?: string; phone?: string }) => void;
  resetDemo: () => void;
}

const StoreContext = createContext<StoreContextValue | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<StoreData>(loadStore);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Penyimpanan penuh atau mode privat: aplikasi tetap berjalan.
    }
  }, [data]);

  const currentUser = useMemo(
    () => data.users.find((user) => user.id === data.sessionUserId) ?? null,
    [data.users, data.sessionUserId],
  );

  const login = useCallback(
    (email: string, password: string): AuthResult => {
      const user = data.users.find(
        (item) => item.email.toLowerCase() === email.trim().toLowerCase(),
      );
      if (!user) return { ok: false, error: "Email belum terdaftar." };
      if (user.password !== password)
        return { ok: false, error: "Kata sandi tidak sesuai." };
      setData((prev) => ({ ...prev, sessionUserId: user.id }));
      return { ok: true, user };
    },
    [data.users],
  );

  const logout = useCallback(() => {
    setData((prev) => ({ ...prev, sessionUserId: null }));
  }, []);

  const register = useCallback(
    (input: {
      name: string;
      email: string;
      phone: string;
      password: string;
    }): AuthResult => {
      const email = input.email.trim().toLowerCase();
      if (
        data.users.some((user) => user.email.toLowerCase() === email)
      ) {
        return { ok: false, error: "Email sudah digunakan." };
      }
      const user: User = {
        id: newId("user"),
        name: input.name.trim(),
        email,
        phone: input.phone.trim(),
        password: input.password,
        role: "customer",
        createdAt: new Date().toISOString(),
      };
      setData((prev) => ({
        ...prev,
        users: [...prev.users, user],
        sessionUserId: user.id,
      }));
      return { ok: true, user };
    },
    [data.users],
  );

  const addToCart = useCallback((line: Omit<CartLine, "id">) => {
    setData((prev) => {
      const existing = prev.cart.find(
        (item) =>
          item.productId === line.productId &&
          item.variantId === line.variantId &&
          item.note.trim().toLowerCase() === line.note.trim().toLowerCase(),
      );
      if (existing) {
        return {
          ...prev,
          cart: prev.cart.map((item) =>
            item.id === existing.id
              ? { ...item, qty: item.qty + line.qty }
              : item,
          ),
        };
      }
      return {
        ...prev,
        cart: [...prev.cart, { ...line, id: newId("cart") }],
      };
    });
  }, []);

  const updateQty = useCallback((lineId: string, qty: number) => {
    setData((prev) => ({
      ...prev,
      cart:
        qty <= 0
          ? prev.cart.filter((item) => item.id !== lineId)
          : prev.cart.map((item) =>
              item.id === lineId ? { ...item, qty } : item,
            ),
    }));
  }, []);

  const removeLine = useCallback((lineId: string) => {
    setData((prev) => ({
      ...prev,
      cart: prev.cart.filter((item) => item.id !== lineId),
    }));
  }, []);

  const clearCart = useCallback(() => {
    setData((prev) => ({ ...prev, cart: [] }));
  }, []);

  const placeOrder = useCallback(
    (input: CheckoutInput): Order => {
      const zone = data.zones.find((item) => item.id === input.zoneId);
      const subtotal = cartSubtotal(data.cart);
      const deliveryFee =
        input.serviceType === "delivery" ? (zone?.fee ?? 0) : 0;
      const now = new Date();
      const order: Order = {
        id: newId("order"),
        code: buildOrderCode(now, data.orderCounter + 1),
        userId: data.sessionUserId ?? undefined,
        customerName: input.customerName,
        phone: input.phone,
        serviceType: input.serviceType,
        tableCode: input.serviceType === "dineIn" ? input.tableCode : undefined,
        address: input.serviceType === "delivery" ? input.address : undefined,
        zoneName: input.serviceType === "delivery" ? zone?.name : undefined,
        items: data.cart.map((line) => ({
          productId: line.productId,
          name: line.name,
          image: line.image,
          emoji: line.emoji,
          variantName: line.variantName,
          unitPrice: line.unitPrice,
          qty: line.qty,
          note: line.note || undefined,
        })),
        subtotal,
        deliveryFee,
        total: subtotal + deliveryFee,
        paymentMethod: input.paymentMethod,
        paymentStatus: input.paymentMethod === "cash" ? "unpaid" : "waiting",
        status: "pending",
        note: input.note,
        createdAt: now.toISOString(),
        timeline: [{ status: "pending", at: now.toISOString() }],
      };
      setData((prev) => ({
        ...prev,
        orders: [order, ...prev.orders],
        cart: [],
        orderCounter: prev.orderCounter + 1,
      }));
      return order;
    },
    [data.cart, data.orderCounter, data.sessionUserId, data.zones],
  );

  const updateOrderStatus = useCallback(
    (orderId: string, status: OrderStatus) => {
      setData((prev) => ({
        ...prev,
        orders: prev.orders.map((order) => {
          if (order.id !== orderId) return order;
          const alreadyThere = order.timeline.some(
            (entry) => entry.status === status,
          );
          return {
            ...order,
            status,
            paymentStatus:
              status === "completed" && order.paymentMethod === "cash"
                ? "paid"
                : order.paymentStatus,
            timeline: alreadyThere
              ? order.timeline
              : [
                  ...order.timeline,
                  { status, at: new Date().toISOString() },
                ],
          };
        }),
      }));
    },
    [],
  );

  const setPaymentStatus = useCallback(
    (orderId: string, status: PaymentStatus) => {
      setData((prev) => ({
        ...prev,
        orders: prev.orders.map((order) =>
          order.id === orderId ? { ...order, paymentStatus: status } : order,
        ),
      }));
    },
    [],
  );

  const toggleStoreOpen = useCallback(() => {
    setData((prev) => ({
      ...prev,
      settings: { ...prev.settings, isOpen: !prev.settings.isOpen },
    }));
  }, []);

  const toggleProductAvailability = useCallback((productId: string) => {
    setData((prev) => ({
      ...prev,
      products: prev.products.map((product) =>
        product.id === productId
          ? { ...product, available: !product.available }
          : product,
      ),
    }));
  }, []);

  const updateSettings = useCallback((patch: Partial<StoreSettings>) => {
    setData((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
  }, []);

  const updateProfile = useCallback(
    (patch: { name?: string; phone?: string }) => {
      setData((prev) => ({
        ...prev,
        users: prev.users.map((user) =>
          user.id === prev.sessionUserId ? { ...user, ...patch } : user,
        ),
      }));
    },
    [],
  );

  const resetDemo = useCallback(() => {
    setData(structuredClone(seedData));
  }, []);

  const value = useMemo<StoreContextValue>(
    () => ({
      data,
      currentUser,
      cartCount: data.cart.reduce((sum, line) => sum + line.qty, 0),
      cartSubtotalValue: cartSubtotal(data.cart),
      login,
      logout,
      register,
      addToCart,
      updateQty,
      removeLine,
      clearCart,
      placeOrder,
      updateOrderStatus,
      setPaymentStatus,
      toggleStoreOpen,
      toggleProductAvailability,
      updateSettings,
      updateProfile,
      resetDemo,
    }),
    [
      data,
      currentUser,
      login,
      logout,
      register,
      addToCart,
      updateQty,
      removeLine,
      clearCart,
      placeOrder,
      updateOrderStatus,
      setPaymentStatus,
      toggleStoreOpen,
      toggleProductAvailability,
      updateSettings,
      updateProfile,
      resetDemo,
    ],
  );

  return (
    <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
  );
}

export function useStore() {
  const context = useContext(StoreContext);
  if (!context) {
    throw new Error("useStore harus dipakai di dalam StoreProvider.");
  }
  return context;
}
