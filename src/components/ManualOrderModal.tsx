import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Image,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { api } from '../api';
import { getImageUrl } from '../screens/AdminMenu';
import { showToast } from '../utils/toast';
import { useAppTheme } from '../theme';

interface ManualOrderModalProps {
  visible: boolean;
  onClose: () => void;
  onOrderCreated: () => void;
  mode?: 'admin' | 'waiter';
  defaultTableNumber?: string;
}

const roundMoney = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const formatMoney = (n: number) => `₹${roundMoney(n).toFixed(2)}`;

export default function ManualOrderModal({
  visible,
  onClose,
  onOrderCreated,
  mode = 'admin',
  defaultTableNumber = '',
}: ManualOrderModalProps) {
  const { colors } = useAppTheme();
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [categories, setCategories] = useState<any[]>([]);
  const [items, setItems] = useState<any[]>([]);
  const [tables, setTables] = useState<any[]>([]);
  const [taxSettings, setTaxSettings] = useState<{ cgstRate?: number; sgstRate?: number; taxRate?: number }>({
    cgstRate: 2.5,
    sgstRate: 2.5,
    taxRate: 5,
  });

  const [step, setStep] = useState<'pick' | 'review'>('pick');
  const [tableNumber, setTableNumber] = useState(defaultTableNumber);
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState('ALL');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [itemNotes, setItemNotes] = useState<Record<string, string>>({});
  const [orderNote, setOrderNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setStep('pick');
    setLoadingCatalog(true);

    const loadCatalog = async () => {
      try {
        const endpoint = mode === 'waiter' ? '/waiter/catalog' : '/admin/catalog';
        const { data } = await api.get(endpoint);
        setCategories(data.categories || []);
        setItems((data.items || []).filter((i: any) => i.isAvailable !== false));
        const fetchedTables = data.tables || [];
        if (data.settings) {
          setTaxSettings(data.settings);
        }
        setTables(fetchedTables);
        if (defaultTableNumber) {
          setTableNumber(defaultTableNumber);
        } else if (fetchedTables.length > 0) {
          const firstFree = fetchedTables.find((t: any) => t.status === 'FREE');
          setTableNumber(firstFree?.number || fetchedTables[0].number);
        } else {
          setTableNumber('Counter');
        }
      } catch {
        showToast('Failed to load menu for manual order', 'error');
      } finally {
        setLoadingCatalog(false);
      }
    };

    loadCatalog();
  }, [visible, mode, defaultTableNumber]);

  const updateCart = (id: string, delta: number) => {
    setCart((prev) => {
      const nextQty = Math.max(0, (prev[id] || 0) + delta);
      const next = { ...prev };
      if (nextQty === 0) {
        delete next[id];
      } else {
        next[id] = nextQty;
      }
      return next;
    });
  };

  const filteredItems = items.filter((item) => {
    const catId = typeof item.categoryId === 'object' ? item.categoryId?._id : item.categoryId;
    const matchCat = activeCategory === 'ALL' || catId === activeCategory;
    const matchSearch = item.name?.toLowerCase().includes(search.toLowerCase());
    return matchCat && matchSearch;
  });

  const cartEntries = Object.entries(cart);
  const totalQty = cartEntries.reduce((sum, [, qty]) => sum + qty, 0);
  const selectedTableObj = tables.find((t) => t.number === tableNumber);

  const subtotal = roundMoney(
    cartEntries.reduce((sum, [id, qty]) => {
      const item = items.find((m) => m._id === id);
      return sum + (item ? Number(item.price || 0) * qty : 0);
    }, 0)
  );
  const cgstRate = Number(taxSettings?.cgstRate ?? (taxSettings?.taxRate ? taxSettings.taxRate / 2 : 0));
  const sgstRate = Number(taxSettings?.sgstRate ?? (taxSettings?.taxRate ? taxSettings.taxRate / 2 : 0));
  const cgst = roundMoney((subtotal * cgstRate) / 100);
  const sgst = roundMoney((subtotal * sgstRate) / 100);
  const tax = roundMoney(cgst + sgst);
  const grandTotal = roundMoney(subtotal + tax);

  const handleSubmit = async () => {
    if (!tableNumber.trim()) {
      showToast('Select a table or Counter', 'error');
      return;
    }
    if (cartEntries.length === 0) {
      showToast('Add at least one item', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        tableNumber: tableNumber.trim(),
        ...(orderNote.trim() ? { note: orderNote.trim() } : {}),
        items: cartEntries.map(([menuItemId, qty]) => {
          const cleanNote = itemNotes[menuItemId]?.trim();
          return {
            menuItemId,
            qty,
            ...(cleanNote ? { note: cleanNote } : {}),
          };
        }),
      };

      const endpoint = mode === 'waiter' ? '/waiter/orders' : '/admin/orders';
      await api.post(endpoint, payload);
      showToast(`✅ Order sent (${totalQty} items)`, 'success');
      setCart({});
      setItemNotes({});
      setOrderNote('');
      setStep('pick');
      onOrderCreated();
      onClose();
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Failed to create order', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]} edges={['top', 'bottom']}>
        {/* Compact Header */}
        <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
          {step === 'review' ? (
            <TouchableOpacity
              onPress={() => setStep('pick')}
              style={[styles.iconCircle, { backgroundColor: colors.surfaceAlt }]}
            >
              <Feather name="arrow-left" size={18} color={colors.text} />
            </TouchableOpacity>
          ) : null}

          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: colors.text }]}>
              {step === 'pick' ? 'New Order' : 'Review & Notes'}
            </Text>
            <Text style={[styles.subtitle, { color: colors.textMuted }]}>
              {tableNumber.toLowerCase() === 'counter'
                ? 'Counter / Parcel'
                : `Table ${tableNumber}${selectedTableObj ? (selectedTableObj.status === 'FREE' ? ' • Free' : ' • Filled') : ''}`}
            </Text>
          </View>

          <TouchableOpacity
            onPress={onClose}
            style={[styles.iconCircle, { backgroundColor: colors.surfaceAlt }]}
          >
            <Feather name="x" size={18} color={colors.text} />
          </TouchableOpacity>
        </View>

        {step === 'pick' ? (
          <>
            {/* Compact Table Chips Row */}
            <View style={[styles.tableBar, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7, paddingHorizontal: 14 }}>
                {tables.map((t) => {
                  const selected = tableNumber === t.number;
                  const isFree = t.status === 'FREE';
                  const isBill = t.status === 'BILL_PENDING';
                  const chipBg = selected
                    ? colors.primary
                    : isFree
                    ? '#ecfdf5'
                    : isBill
                    ? '#fff1f2'
                    : '#fff7ed';
                  const chipBorder = selected
                    ? colors.primary
                    : isFree
                    ? '#86efac'
                    : isBill
                    ? '#fda4af'
                    : '#fdba74';
                  const chipTextColor = selected
                    ? '#ffffff'
                    : isFree
                    ? '#15803d'
                    : isBill
                    ? '#be123c'
                    : '#c2410c';
                  const dotColor = selected ? '#ffffff' : isFree ? '#16a34a' : isBill ? '#e11d48' : '#ea580c';

                  return (
                    <TouchableOpacity
                      key={t._id}
                      onPress={() => setTableNumber(t.number)}
                      style={[styles.tableChip, { backgroundColor: chipBg, borderColor: chipBorder }]}
                      activeOpacity={0.8}
                    >
                      <View style={[styles.dot, { backgroundColor: dotColor }]} />
                      <Text style={[styles.tableChipText, { color: chipTextColor }]}>
                        T{t.number}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
                <TouchableOpacity
                  onPress={() => setTableNumber('Counter')}
                  style={[
                    styles.tableChip,
                    {
                      backgroundColor: tableNumber.toLowerCase() === 'counter' ? '#d97706' : colors.surfaceAlt,
                      borderColor: tableNumber.toLowerCase() === 'counter' ? '#d97706' : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.tableChipText,
                      { color: tableNumber.toLowerCase() === 'counter' ? '#fff' : colors.text },
                    ]}
                  >
                    Counter
                  </Text>
                </TouchableOpacity>
              </ScrollView>
            </View>

            {/* Compact Search + Category Bar */}
            <View style={[styles.searchSection, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
              <View style={[styles.searchBox, { backgroundColor: colors.surfaceAlt }]}>
                <Feather name="search" size={14} color={colors.textMuted} />
                <TextInput
                  value={search}
                  onChangeText={setSearch}
                  placeholder="Search menu..."
                  placeholderTextColor={colors.textMuted}
                  style={[styles.searchInput, { color: colors.text }]}
                />
                {search.length > 0 && (
                  <TouchableOpacity onPress={() => setSearch('')}>
                    <Feather name="x" size={14} color={colors.textMuted} />
                  </TouchableOpacity>
                )}
              </View>

              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginTop: 8 }}>
                <TouchableOpacity
                  onPress={() => setActiveCategory('ALL')}
                  style={[
                    styles.catChip,
                    { backgroundColor: activeCategory === 'ALL' ? colors.primary : colors.surfaceAlt },
                  ]}
                >
                  <Text style={[styles.catText, { color: activeCategory === 'ALL' ? '#fff' : colors.textMuted }]}>
                    All
                  </Text>
                </TouchableOpacity>
                {categories.map((c) => (
                  <TouchableOpacity
                    key={c._id}
                    onPress={() => setActiveCategory(c._id)}
                    style={[
                      styles.catChip,
                      { backgroundColor: activeCategory === c._id ? colors.primary : colors.surfaceAlt },
                    ]}
                  >
                    <Text style={[styles.catText, { color: activeCategory === c._id ? '#fff' : colors.textMuted }]}>
                      {c.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>

            {/* Full-height Dish Picker List */}
            {loadingCatalog ? (
              <View style={styles.center}>
                <ActivityIndicator size="large" color={colors.primary} />
              </View>
            ) : (
              <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 12, gap: 9, paddingBottom: 90 }}>
                {filteredItems.map((item) => {
                  const qty = cart[item._id] || 0;
                  return (
                    <View
                      key={item._id}
                      style={[
                        styles.itemCard,
                        {
                          backgroundColor: colors.surface,
                          borderColor: qty > 0 ? colors.primary : colors.border,
                        },
                      ]}
                    >
                      <View style={[styles.thumbBox, { backgroundColor: colors.surfaceAlt }]}>
                        {item.image ? (
                          <Image source={{ uri: getImageUrl(item.image) }} style={styles.thumb} resizeMode="cover" />
                        ) : (
                          <Feather name="coffee" size={18} color={colors.textMuted} />
                        )}
                      </View>

                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                          <View
                            style={[
                              styles.vegDot,
                              { backgroundColor: item.isVeg !== false ? '#16a34a' : '#dc2626' },
                            ]}
                          />
                          <Text style={[styles.itemName, { color: colors.text }]} numberOfLines={1}>
                            {item.name}
                          </Text>
                        </View>
                        <Text style={[styles.itemPrice, { color: colors.textMuted }]}>₹{item.price}</Text>
                      </View>

                      {qty > 0 ? (
                        <View style={[styles.stepper, { backgroundColor: colors.primarySoft }]}>
                          <TouchableOpacity
                            onPress={() => updateCart(item._id, -1)}
                            style={[styles.stepBtn, { backgroundColor: colors.surface }]}
                          >
                            <Feather name="minus" size={13} color={colors.primary} />
                          </TouchableOpacity>
                          <Text style={[styles.stepQty, { color: colors.text }]}>{qty}</Text>
                          <TouchableOpacity
                            onPress={() => updateCart(item._id, 1)}
                            style={[styles.stepBtn, { backgroundColor: colors.primary }]}
                          >
                            <Feather name="plus" size={13} color="#fff" />
                          </TouchableOpacity>
                        </View>
                      ) : (
                        <TouchableOpacity
                          onPress={() => updateCart(item._id, 1)}
                          style={[styles.addBtn, { backgroundColor: colors.primarySoft }]}
                        >
                          <Text style={[styles.addBtnText, { color: colors.primaryText }]}>ADD</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  );
                })}
              </ScrollView>
            )}

            {/* Floating Bottom Cart Bar */}
            {cartEntries.length > 0 && (
              <View style={styles.floatingBarWrap}>
                <TouchableOpacity
                  onPress={() => setStep('review')}
                  style={[styles.floatingBar, { backgroundColor: colors.primary }]}
                  activeOpacity={0.9}
                >
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text style={styles.floatingSmall}>
                      {totalQty} ITEM{totalQty > 1 ? 'S' : ''} • {formatMoney(grandTotal)}
                    </Text>
                    <Text style={styles.floatingSub} numberOfLines={1}>
                      {tableNumber.toLowerCase() === 'counter' ? 'Counter' : `Table ${tableNumber}`} • Sub ₹{subtotal.toFixed(0)}{tax > 0 ? ` + GST ₹${tax.toFixed(2)}` : ''}
                    </Text>
                  </View>
                  <View style={styles.floatingAction}>
                    <Text style={styles.floatingActionText}>Review</Text>
                    <Feather name="arrow-right" size={16} color={colors.primary} />
                  </View>
                </TouchableOpacity>
              </View>
            )}
          </>
        ) : (
          /* Step 2: Clean Review & Per-Item Cooking Notes */
          <>
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 14, gap: 12 }}>
              {cartEntries.map(([id, qty]) => {
                const item = items.find((m) => m._id === id);
                if (!item) return null;
                return (
                  <View key={id} style={[styles.reviewCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                    <View style={styles.reviewTop}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.reviewName, { color: colors.text }]} numberOfLines={1}>
                          {qty}× {item.name}
                        </Text>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: colors.textMuted, marginTop: 2 }}>
                          ₹{item.price} × {qty} = {formatMoney(Number(item.price || 0) * qty)}
                        </Text>
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <TouchableOpacity
                          onPress={() => updateCart(id, -1)}
                          style={[styles.miniBtn, { backgroundColor: colors.surfaceAlt }]}
                        >
                          <Feather name="minus" size={12} color={colors.text} />
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => updateCart(id, 1)}
                          style={[styles.miniBtn, { backgroundColor: colors.primarySoft }]}
                        >
                          <Feather name="plus" size={12} color={colors.primary} />
                        </TouchableOpacity>
                      </View>
                    </View>

                    <TextInput
                      value={itemNotes[id] || ''}
                      onChangeText={(t) => setItemNotes((prev) => ({ ...prev, [id]: t }))}
                      placeholder="Optional note for item..."
                      placeholderTextColor="#94a3b8"
                      style={[styles.noteInput, { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text }]}
                    />
                  </View>
                );
              })}

              <View style={[styles.reviewCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Text style={[styles.overallLabel, { color: colors.textMuted }]}>SPECIAL ORDER INSTRUCTIONS</Text>
                <TextInput
                  value={orderNote}
                  onChangeText={setOrderNote}
                  placeholder="Optional overall kitchen note..."
                  placeholderTextColor="#94a3b8"
                  style={[styles.noteInput, { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text }]}
                />
              </View>

              <View style={[styles.reviewCard, { backgroundColor: colors.surface, borderColor: colors.border, gap: 6 }]}>
                <Text style={[styles.overallLabel, { color: colors.textMuted, marginBottom: 2 }]}>PRICE BREAKDOWN</Text>
                <View style={styles.priceRow}>
                  <Text style={[styles.priceLabel, { color: colors.textMuted }]}>Items Subtotal ({totalQty})</Text>
                  <Text style={[styles.priceValue, { color: colors.text }]}>{formatMoney(subtotal)}</Text>
                </View>
                <View style={styles.priceRow}>
                  <Text style={[styles.priceLabel, { color: colors.textMuted }]}>CGST ({cgstRate}%)</Text>
                  <Text style={[styles.priceValue, { color: colors.text }]}>{formatMoney(cgst)}</Text>
                </View>
                <View style={styles.priceRow}>
                  <Text style={[styles.priceLabel, { color: colors.textMuted }]}>SGST ({sgstRate}%)</Text>
                  <Text style={[styles.priceValue, { color: colors.text }]}>{formatMoney(sgst)}</Text>
                </View>
                <View style={[styles.priceDivider, { backgroundColor: colors.border }]} />
                <View style={styles.priceRow}>
                  <Text style={[styles.priceTotalLabel, { color: colors.text }]}>Grand Total</Text>
                  <Text style={[styles.priceTotalValue, { color: colors.primary }]}>{formatMoney(grandTotal)}</Text>
                </View>
              </View>
            </ScrollView>

            <View style={[styles.reviewFooter, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
              <TouchableOpacity
                onPress={handleSubmit}
                disabled={submitting || cartEntries.length === 0}
                style={[styles.sendBtn, { backgroundColor: colors.primary, opacity: submitting || cartEntries.length === 0 ? 0.5 : 1 }]}
              >
                {submitting ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Text style={styles.sendBtnText}>Send to Kitchen • {formatMoney(grandTotal)}</Text>
                )}
              </TouchableOpacity>
            </View>
          </>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  iconCircle: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 17, fontWeight: '900' },
  subtitle: { fontSize: 12, fontWeight: '600' },
  tableBar: { paddingVertical: 8, borderBottomWidth: 1 },
  tableChip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, paddingVertical: 6, borderRadius: 10, borderWidth: 1 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  tableChipText: { fontSize: 12, fontWeight: '800' },
  searchSection: { paddingHorizontal: 14, paddingVertical: 8, borderBottomWidth: 1 },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7 },
  searchInput: { flex: 1, fontSize: 13 },
  catChip: { paddingHorizontal: 11, paddingVertical: 5, borderRadius: 14 },
  catText: { fontSize: 11, fontWeight: '700' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  itemCard: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 14, padding: 10, borderWidth: 1 },
  thumbBox: { width: 46, height: 46, borderRadius: 10, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  thumb: { width: '100%', height: '100%' },
  vegDot: { width: 8, height: 8, borderRadius: 4 },
  itemName: { fontSize: 14, fontWeight: '700', flex: 1 },
  itemPrice: { fontSize: 12, fontWeight: '600', marginTop: 2 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 7, borderRadius: 10, padding: 3 },
  stepBtn: { width: 25, height: 25, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  stepQty: { fontSize: 13, fontWeight: '900', minWidth: 16, textAlign: 'center' },
  addBtn: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 9 },
  addBtnText: { fontSize: 12, fontWeight: '800' },
  floatingBarWrap: { position: 'absolute', bottom: 14, left: 14, right: 14 },
  floatingBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 16,
  },
  floatingSmall: { color: '#fff', fontSize: 13, fontWeight: '900' },
  floatingSub: { color: 'rgba(255,255,255,0.85)', fontSize: 11, marginTop: 1 },
  floatingAction: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#fff', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  floatingActionText: { fontSize: 13, fontWeight: '900', color: '#0f172a' },
  reviewCard: { borderRadius: 14, padding: 12, borderWidth: 1 },
  reviewTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  reviewName: { fontSize: 14, fontWeight: '800', flex: 1 },
  miniBtn: { width: 26, height: 26, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  noteInput: { marginTop: 8, borderWidth: 1, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 8, fontSize: 12 },
  overallLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  priceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  priceLabel: { fontSize: 13, fontWeight: '600' },
  priceValue: { fontSize: 13, fontWeight: '700' },
  priceDivider: { height: 1, marginVertical: 3 },
  priceTotalLabel: { fontSize: 14, fontWeight: '900' },
  priceTotalValue: { fontSize: 16, fontWeight: '900' },
  reviewFooter: { padding: 14, borderTopWidth: 1 },
  sendBtn: { borderRadius: 14, paddingVertical: 14, alignItems: 'center' },
  sendBtnText: { color: '#fff', fontSize: 15, fontWeight: '900' },
});
