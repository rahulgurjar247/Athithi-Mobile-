import React, { useEffect, useState } from 'react';
import { 
  View, Text, ScrollView, TouchableOpacity, StyleSheet, 
  ActivityIndicator, TextInput, Modal, Image, Alert, 
  KeyboardAvoidingView, Platform, Switch, RefreshControl 
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { api, HOST_IP } from '../api';
import { showToast } from '../../App';
import { useAppTheme } from '../theme';

export const getImageUrl = (url?: string) => {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) {
    return url;
  }
  return `http://${HOST_IP}:5000${url.startsWith('/') ? '' : '/'}${url}`;
};

export default function AdminMenu() {
  const { colors } = useAppTheme();
  const [categories, setCategories] = useState<any[]>([]);
  const [items, setItems] = useState<any[]>([]);
  const [activeCategory, setActiveCategory] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);

  // Add/Edit Item Modal State
  const [modalVisible, setModalVisible] = useState(false);
  const [editingItem, setEditingItem] = useState<any>(null);
  
  // Category Modal State
  const [categoryModalVisible, setCategoryModalVisible] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [creatingCat, setCreatingCat] = useState(false);

  // Form State
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [originalPrice, setOriginalPrice] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [isVeg, setIsVeg] = useState(true);
  const [isAvailable, setIsAvailable] = useState(true);
  const [image, setImage] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);

  const fetchData = async () => {
    try {
      const catRes = await api.get('/admin/categories');
      const itemRes = await api.get('/admin/menu-items');
      setCategories(catRes.data || []);
      setItems(itemRes.data || []);
    } catch (e) {
      console.log('Error fetching menu data:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => { 
    fetchData(); 
  }, []);

  const toggleAvailability = async (itemId: string) => {
    try {
      await api.patch(`/admin/menu-items/${itemId}/toggle-availability`);
      fetchData();
    } catch (e) {
      console.log('Error toggling availability:', e);
    }
  };

  const deleteItem = async (itemId: string) => {
    Alert.alert('Delete Item', 'Are you sure you want to delete this item?', [
      { text: 'Cancel', style: 'cancel' },
      { 
        text: 'Delete', 
        style: 'destructive', 
        onPress: async () => {
          try {
            await api.delete(`/admin/menu-items/${itemId}`);
            fetchData();
          } catch (e) {
            console.log('Error deleting item:', e);
          }
        } 
      }
    ]);
  };

  const handleCreateCategory = async () => {
    if (!newCatName.trim()) {
      Alert.alert('Required', 'Please enter a category name');
      return;
    }
    setCreatingCat(true);
    try {
      const { data } = await api.post('/admin/categories', { name: newCatName.trim() });
      setCategories(prev => [...prev, data]);
      setCategoryId(data._id);
      setNewCatName('');
      setCategoryModalVisible(false);
      Alert.alert('Success', `Category "${data.name}" created!`);
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.message || 'Failed to create category');
    } finally {
      setCreatingCat(false);
    }
  };

  const handleDeleteCategory = (catId: string, catName: string) => {
    Alert.alert('Delete Category', `Delete category "${catName}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/admin/categories/${catId}`);
            setCategories(prev => prev.filter(c => c._id !== catId));
            if (activeCategory === catId) setActiveCategory('');
            fetchData();
          } catch (e: any) {
            Alert.alert('Error', e.response?.data?.message || 'Failed to delete category');
          }
        }
      }
    ]);
  };

  // Real Photo Upload using expo-image-picker
  const handlePickImage = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Permission Denied', 'Please grant photo library access to upload dish images.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [4, 3],
        quality: 0.7,
        base64: true,
      });

      if (!result.canceled && result.assets && result.assets[0]) {
        const asset = result.assets[0];
        setUploadingImage(true);

        try {
          if (asset.base64) {
            const base64Data = `data:image/jpeg;base64,${asset.base64}`;
            const res = await api.post('/upload', { image: base64Data, filename: 'dish.jpg' });
            setImage(res.data.url);
            showToast('Image uploaded!', 'success');
          } else {
            showToast('Could not read image data', 'error');
          }
        } catch (uploadErr) {
          console.warn('Backend upload failed:', uploadErr);
          showToast('Image upload failed. Check connection.', 'error');
        } finally {
          setUploadingImage(false);
        }
      }
    } catch (err) {
      console.error('Error picking image:', err);
      Alert.alert('Error', 'Could not open image picker');
    }
  };

  const openAddModal = () => {
    setEditingItem(null);
    setName('');
    setPrice('');
    setOriginalPrice('');
    setDescription('');
    setCategoryId(activeCategory || (categories[0]?._id || ''));
    setIsVeg(true);
    setIsAvailable(true);
    setImage('');
    setModalVisible(true);
  };

  const openEditModal = (item: any) => {
    setEditingItem(item);
    setName(item.name);
    setPrice(item.price ? item.price.toString() : '');
    setOriginalPrice(item.originalPrice ? item.originalPrice.toString() : '');
    setDescription(item.description || '');
    setCategoryId(item.categoryId || '');
    setIsVeg(item.isVeg);
    setIsAvailable(item.isAvailable ?? true);
    setImage(item.image || '');
    setModalVisible(true);
  };

  const handleSave = async () => {
    if (!name.trim()) {
      Alert.alert('Required', 'Please enter dish name');
      return;
    }
    if (!price || Number(price) <= 0) {
      Alert.alert('Required', 'Please enter a valid selling price');
      return;
    }
    if (!categoryId) {
      Alert.alert('Required', 'Please select or create a category');
      return;
    }

    try {
      const payload: any = {
        name: name.trim(),
        price: Number(price),
        categoryId,
        description: description.trim(),
        isVeg,
        isAvailable,
        image
      };

      if (originalPrice && Number(originalPrice) > 0) {
        payload.originalPrice = Number(originalPrice);
      } else {
        payload.originalPrice = undefined;
      }

      if (editingItem) {
        await api.put(`/admin/menu-items/${editingItem._id}`, payload);
      } else {
        await api.post('/admin/menu-items', payload);
      }
      
      setModalVisible(false);
      fetchData();
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.message || 'Failed to save item');
    }
  };

  const filteredItems = items.filter(i => {
    const matchesCat = !activeCategory || i.categoryId === activeCategory;
    const matchesSearch = !searchQuery.trim() || i.name?.toLowerCase().includes(searchQuery.trim().toLowerCase());
    return matchesCat && matchesSearch;
  });

  // Discount calculation
  const numPrice = Number(price);
  const numOrig = Number(originalPrice);
  const discountPercent = numOrig > numPrice && numPrice > 0 
    ? Math.round(((numOrig - numPrice) / numOrig) * 100) 
    : 0;

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.bg }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <View>
          <Text style={[styles.title, { color: colors.text }]}>Menu Management</Text>
          <Text style={[styles.subTitle, { color: colors.textMuted }]}>Organize categories & dishes</Text>
        </View>
        <TouchableOpacity style={[styles.addBtn, { backgroundColor: colors.primary }]} onPress={openAddModal}>
          <Feather name="plus" size={16} color="#fff" />
          <Text style={styles.addBtnText}>Add Dish</Text>
        </TouchableOpacity>
      </View>

      {/* Categories Horizontal Bar */}
      <View style={[styles.catBar, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catScroll}>
          <TouchableOpacity 
            onPress={() => setActiveCategory('')}
            style={[styles.catTab, { backgroundColor: colors.surfaceAlt }, activeCategory === '' && { backgroundColor: colors.primary }]}
          >
            <Text style={[styles.catText, { color: colors.textMuted }, activeCategory === '' && styles.catTextActive]}>
              All ({items.length})
            </Text>
          </TouchableOpacity>

          {categories.map(cat => {
            const count = items.filter(i => i.categoryId === cat._id).length;
            const isSelected = activeCategory === cat._id;
            return (
              <TouchableOpacity 
                key={cat._id} 
                onPress={() => setActiveCategory(cat._id)}
                onLongPress={() => handleDeleteCategory(cat._id, cat.name)}
                style={[styles.catTab, { backgroundColor: colors.surfaceAlt }, isSelected && { backgroundColor: colors.primary }]}
              >
                <Text style={[styles.catText, { color: colors.textMuted }, isSelected && styles.catTextActive]}>
                  {cat.name} ({count})
                </Text>
              </TouchableOpacity>
            );
          })}

          <TouchableOpacity 
            onPress={() => setCategoryModalVisible(true)}
            style={styles.newCatBtn}
          >
            <Feather name="folder-plus" size={14} color="#0284c7" />
            <Text style={styles.newCatBtnText}>+ Category</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>

      {/* Search Bar */}
      <View style={[styles.searchWrap, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Feather name="search" size={15} color={colors.textMuted} />
        <TextInput
          style={[styles.searchInput, { color: colors.text }]}
          placeholder="Search dishes..."
          placeholderTextColor={colors.textMuted}
          value={searchQuery}
          onChangeText={setSearchQuery}
        />
        {searchQuery.length > 0 && (
          <TouchableOpacity onPress={() => setSearchQuery('')}>
            <Feather name="x" size={15} color={colors.textMuted} />
          </TouchableOpacity>
        )}
      </View>

      {/* Menu Items List */}
      <ScrollView
        style={[styles.list, { backgroundColor: colors.bg }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => { setRefreshing(true); fetchData(); }}
            colors={[colors.primary]}
          />
        }
      >
        {filteredItems.map(item => {
          const itemCat = categories.find(c => c._id === item.categoryId);
          const hasDiscount = item.originalPrice && item.originalPrice > item.price;
          const disc = hasDiscount ? Math.round(((item.originalPrice - item.price) / item.originalPrice) * 100) : 0;

          return (
            <View key={item._id} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={styles.cardHeaderRow}>
                <View style={styles.cardInfo}>
                  <View style={styles.nameRow}>
                    <View style={[styles.vegIcon, { borderColor: item.isVeg ? '#16a34a' : '#dc2626' }]}>
                      <View style={[styles.vegDot, { backgroundColor: item.isVeg ? '#16a34a' : '#dc2626' }]} />
                    </View>
                    <Text style={[styles.itemName, { color: colors.text }]}>{item.name}</Text>
                  </View>
                  <Text style={styles.categoryBadge}>{itemCat?.name || 'Uncategorized'}</Text>
                  
                  {/* Price with 2-options display */}
                  <View style={styles.priceRow}>
                    <Text style={[styles.itemPrice, { color: colors.text }]}>₹{item.price}</Text>
                    {hasDiscount && (
                      <>
                        <Text style={styles.itemOrigPrice}>₹{item.originalPrice}</Text>
                        <View style={styles.discBadge}>
                          <Text style={styles.discText}>{disc}% OFF</Text>
                        </View>
                      </>
                    )}
                  </View>

                  {item.description ? (
                    <Text style={styles.itemDesc} numberOfLines={2}>{item.description}</Text>
                  ) : null}
                </View>

                {item.image ? (
                  <Image source={{ uri: getImageUrl(item.image) }} style={styles.thumbImage} />
                ) : (
                  <View style={styles.noThumb}>
                    <Feather name="image" size={20} color="#cbd5e1" />
                  </View>
                )}
              </View>

              <View style={styles.cardActions}>
                <TouchableOpacity 
                  onPress={() => toggleAvailability(item._id)}
                  style={[styles.toggleBtn, item.isAvailable ? styles.toggleActive : styles.toggleInactive]}
                >
                  <Text style={item.isAvailable ? styles.toggleTextActive : styles.toggleTextInactive}>
                    {item.isAvailable ? '✓ In Stock' : '✕ Out of Stock'}
                  </Text>
                </TouchableOpacity>
                
                <View style={styles.actionIcons}>
                  <TouchableOpacity onPress={() => openEditModal(item)} style={styles.iconBtn}>
                    <Feather name="edit-2" size={16} color="#4b5563" />
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => deleteItem(item._id)} style={styles.iconBtn}>
                    <Feather name="trash-2" size={16} color="#ef4444" />
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          );
        })}

        {filteredItems.length === 0 && (
          <View style={styles.emptyContainer}>
            <Feather name="coffee" size={36} color="#94a3b8" />
            <Text style={styles.emptyText}>No dishes in this category</Text>
            <TouchableOpacity onPress={openAddModal} style={styles.emptyAddBtn}>
              <Text style={styles.emptyAddText}>+ Add New Dish</Text>
            </TouchableOpacity>
          </View>
        )}
        <View style={{ height: 100 }} />
      </ScrollView>

      {/* COMPACT ADD/EDIT DISH MODAL */}
      <Modal visible={modalVisible} animationType="slide" presentationStyle="pageSheet">
        <KeyboardAvoidingView 
          behavior={Platform.OS === 'ios' ? 'padding' : undefined} 
          style={styles.modalContainer}
        >
          <View style={styles.modalHeader}>
            <View>
              <Text style={styles.modalTitle}>{editingItem ? 'Edit Dish' : 'New Dish'}</Text>
              <Text style={styles.modalSub}>Fill in details to publish on digital menu</Text>
            </View>
            <TouchableOpacity style={styles.closeBtn} onPress={() => setModalVisible(false)}>
              <Feather name="x" size={20} color="#111827" />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.modalBody} showsVerticalScrollIndicator={false}>
            {/* Real Photo Upload Tile */}
            <TouchableOpacity 
              style={styles.imageUploadBtn} 
              onPress={handlePickImage} 
              activeOpacity={0.8}
            >
              {image ? (
                <>
                  <Image source={{ uri: getImageUrl(image) }} style={styles.uploadedImage} />
                  <View style={styles.imageOverlay}>
                    <Feather name="camera" size={20} color="#fff" />
                    <Text style={styles.imageOverlayText}>Change Photo</Text>
                  </View>
                </>
              ) : (
                <View style={styles.uploadPlaceholder}>
                  {uploadingImage ? (
                    <ActivityIndicator size="small" color="#0284c7" />
                  ) : (
                    <>
                      <View style={styles.uploadCircle}>
                        <Feather name="camera" size={24} color="#0284c7" />
                      </View>
                      <Text style={styles.uploadTitle}>Choose Food Image</Text>
                      <Text style={styles.uploadSub}>Tap to pick from phone gallery</Text>
                    </>
                  )}
                </View>
              )}
            </TouchableOpacity>

            {image ? (
              <TouchableOpacity onPress={() => setImage('')} style={styles.removeImageBtn}>
                <Text style={styles.removeImageText}>✕ Remove photo</Text>
              </TouchableOpacity>
            ) : null}

            {/* Dish Name */}
            <View style={styles.inputGroup}>
              <Text style={styles.label}>Dish Name *</Text>
              <TextInput 
                style={styles.input} 
                placeholder="e.g. Paneer Butter Masala" 
                value={name} 
                onChangeText={setName} 
              />
            </View>

            {/* Dynamic Category Chips (Zero Hardcoded) */}
            <View style={styles.inputGroup}>
              <View style={styles.labelWithAction}>
                <Text style={styles.label}>Category *</Text>
                <TouchableOpacity onPress={() => setCategoryModalVisible(true)}>
                  <Text style={styles.actionLink}>+ New Category</Text>
                </TouchableOpacity>
              </View>

              {categories.length === 0 ? (
                <TouchableOpacity 
                  onPress={() => setCategoryModalVisible(true)}
                  style={styles.noCatPrompt}
                >
                  <Text style={styles.noCatPromptText}>+ Click here to create your first category</Text>
                </TouchableOpacity>
              ) : (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll}>
                  {categories.map(cat => (
                    <TouchableOpacity 
                      key={cat._id} 
                      onPress={() => setCategoryId(cat._id)}
                      style={[styles.chip, categoryId === cat._id && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, categoryId === cat._id && styles.chipTextActive]}>
                        {cat.name}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}
            </View>

            {/* 2-Option Pricing Row: Selling Price vs MRP Discount */}
            <View style={styles.priceContainer}>
              <View style={styles.priceHeader}>
                <Text style={styles.priceGroupTitle}>Pricing & Discount</Text>
                {discountPercent > 0 && (
                  <View style={styles.activeDiscountBadge}>
                    <Text style={styles.activeDiscountText}>{discountPercent}% OFF</Text>
                  </View>
                )}
              </View>

              <View style={styles.twoColRow}>
                <View style={styles.halfCol}>
                  <Text style={styles.subLabel}>Selling Price (₹) *</Text>
                  <TextInput 
                    style={[styles.input, styles.boldInput]} 
                    placeholder="199" 
                    value={price} 
                    onChangeText={setPrice} 
                    keyboardType="numeric" 
                  />
                </View>
                <View style={styles.halfCol}>
                  <Text style={styles.subLabel}>Original / MRP (₹)</Text>
                  <TextInput 
                    style={styles.input} 
                    placeholder="249" 
                    value={originalPrice} 
                    onChangeText={setOriginalPrice} 
                    keyboardType="numeric" 
                  />
                </View>
              </View>
            </View>

            {/* Dietary Preference */}
            <Text style={styles.label}>Dietary Type</Text>
            <View style={styles.dietaryRow}>
              <TouchableOpacity 
                style={[styles.dietBtn, isVeg && styles.dietBtnVeg]} 
                onPress={() => setIsVeg(true)}
              >
                <Feather name="check-circle" size={16} color={isVeg ? '#16a34a' : '#9ca3af'} />
                <Text style={[styles.dietText, isVeg && { color: '#16a34a', fontWeight: 'bold' }]}>
                  Veg 🟢
                </Text>
              </TouchableOpacity>
              <TouchableOpacity 
                style={[styles.dietBtn, !isVeg && styles.dietBtnNonVeg]} 
                onPress={() => setIsVeg(false)}
              >
                <Feather name="x-circle" size={16} color={!isVeg ? '#dc2626' : '#9ca3af'} />
                <Text style={[styles.dietText, !isVeg && { color: '#dc2626', fontWeight: 'bold' }]}>
                  Non-Veg 🔴
                </Text>
              </TouchableOpacity>
            </View>

            {/* Status Switch */}
            <View style={styles.switchRow}>
              <View>
                <Text style={styles.labelItem}>Available in Menu?</Text>
                <Text style={styles.switchSub}>{isAvailable ? 'Customers can order' : 'Marked Out of Stock'}</Text>
              </View>
              <Switch
                trackColor={{ false: '#d1d5db', true: '#10b981' }}
                thumbColor="#fff"
                onValueChange={setIsAvailable}
                value={isAvailable}
              />
            </View>

            {/* Optional Description */}
            <View style={styles.inputGroup}>
              <Text style={styles.label}>Description (Optional)</Text>
              <TextInput 
                style={[styles.input, styles.textArea]} 
                placeholder="Ingredients, taste, serving..." 
                value={description} 
                onChangeText={setDescription} 
                multiline 
              />
            </View>

            {/* Submit Button */}
            <TouchableOpacity style={styles.saveBtn} onPress={handleSave}>
              <Feather name="check" size={18} color="#fff" />
              <Text style={styles.saveBtnText}>{editingItem ? 'Save Changes' : 'Publish Dish'}</Text>
            </TouchableOpacity>
            <View style={{ height: 60 }} />
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      {/* CREATE CATEGORY MODAL */}
      <Modal visible={categoryModalVisible} transparent animationType="fade">
        <View style={styles.categoryModalBackdrop}>
          <View style={styles.categoryModalBox}>
            <Text style={styles.catModalTitle}>Create New Category</Text>
            <Text style={styles.catModalSub}>e.g. Starters, Tandoor Special, Mocktails</Text>

            <TextInput 
              style={styles.catModalInput}
              placeholder="Category name..."
              value={newCatName}
              onChangeText={setNewCatName}
              autoFocus
            />

            <View style={styles.catModalActions}>
              <TouchableOpacity 
                style={styles.catModalCancel} 
                onPress={() => { setCategoryModalVisible(false); setNewCatName(''); }}
              >
                <Text style={styles.catModalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity 
                style={styles.catModalSave} 
                onPress={handleCreateCategory}
                disabled={creatingCat}
              >
                {creatingCat ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.catModalSaveText}>Create</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f8fafc' },
  container: { flex: 1, backgroundColor: '#f8fafc' },
  searchWrap: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: '#fff', marginHorizontal: 14, marginTop: 10, marginBottom: 2,
    paddingHorizontal: 12, paddingVertical: 9, borderRadius: 12,
    borderWidth: 1, borderColor: '#e2e8f0',
  },
  searchInput: { flex: 1, fontSize: 13, color: '#0f172a', fontWeight: '500' },
  header: { 
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', 
    padding: 16, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#f1f5f9' 
  },
  title: { fontSize: 20, fontWeight: '800', color: '#0f172a' },
  subTitle: { fontSize: 12, color: '#64748b', marginTop: 1 },
  addBtn: { 
    backgroundColor: '#0284c7', paddingHorizontal: 14, paddingVertical: 8, 
    borderRadius: 10, flexDirection: 'row', alignItems: 'center', gap: 6 
  },
  addBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 13 },
  
  catBar: { backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  catScroll: { paddingHorizontal: 12, paddingVertical: 10, gap: 8, alignItems: 'center' },
  catTab: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 8, backgroundColor: '#f1f5f9' },
  catTabActive: { backgroundColor: '#0284c7' },
  catText: { color: '#64748b', fontWeight: '600', fontSize: 13 },
  catTextActive: { color: '#fff', fontWeight: 'bold' },
  newCatBtn: { 
    flexDirection: 'row', alignItems: 'center', gap: 4, 
    paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, 
    borderWidth: 1, borderColor: '#bae6fd', backgroundColor: '#f0f9ff' 
  },
  newCatBtnText: { color: '#0284c7', fontSize: 12, fontWeight: 'bold' },

  list: { padding: 14 },
  card: { 
    backgroundColor: '#fff', padding: 14, borderRadius: 14, marginBottom: 12, 
    borderWidth: 1, borderColor: '#f1f5f9' 
  },
  cardHeaderRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  cardInfo: { flex: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 3 },
  vegIcon: { width: 13, height: 13, borderWidth: 1, justifyContent: 'center', alignItems: 'center', borderRadius: 2 },
  vegDot: { width: 5, height: 5, borderRadius: 2.5 },
  itemName: { fontSize: 16, fontWeight: 'bold', color: '#0f172a' },
  categoryBadge: { fontSize: 11, color: '#64748b', fontWeight: '600', marginBottom: 4 },
  
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  itemPrice: { fontSize: 15, fontWeight: '800', color: '#0f172a' },
  itemOrigPrice: { fontSize: 13, color: '#94a3b8', textDecorationLine: 'line-through' },
  discBadge: { backgroundColor: '#dcfce7', paddingHorizontal: 5, paddingVertical: 1.5, borderRadius: 4 },
  discText: { fontSize: 10, fontWeight: 'bold', color: '#16a34a' },
  itemDesc: { fontSize: 12, color: '#64748b', lineHeight: 16, marginTop: 2 },
  
  thumbImage: { width: 70, height: 70, borderRadius: 10, backgroundColor: '#f1f5f9' },
  noThumb: { width: 70, height: 70, borderRadius: 10, backgroundColor: '#f8fafc', justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: '#f1f5f9' },
  
  cardActions: { 
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', 
    borderTopWidth: 1, borderTopColor: '#f8fafc', paddingTop: 10, marginTop: 10 
  },
  actionIcons: { flexDirection: 'row', gap: 14 },
  iconBtn: { padding: 4 },
  
  toggleBtn: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6 },
  toggleActive: { backgroundColor: '#dcfce7' },
  toggleInactive: { backgroundColor: '#f1f5f9' },
  toggleTextActive: { color: '#166534', fontSize: 11, fontWeight: 'bold' },
  toggleTextInactive: { color: '#64748b', fontSize: 11, fontWeight: 'bold' },
  
  emptyContainer: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 10 },
  emptyText: { color: '#94a3b8', fontSize: 14, fontWeight: '500' },
  emptyAddBtn: { backgroundColor: '#0284c7', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 8 },
  emptyAddText: { color: '#fff', fontSize: 12, fontWeight: 'bold' },

  // Modal Styles
  modalContainer: { flex: 1, backgroundColor: '#fff' },
  modalHeader: { 
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', 
    padding: 16, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' 
  },
  modalTitle: { fontSize: 18, fontWeight: '800', color: '#0f172a' },
  modalSub: { fontSize: 12, color: '#64748b' },
  closeBtn: { backgroundColor: '#f1f5f9', padding: 6, borderRadius: 8 },
  modalBody: { padding: 16 },

  imageUploadBtn: { 
    height: 140, backgroundColor: '#f0f9ff', borderWidth: 1.5, 
    borderColor: '#bae6fd', borderStyle: 'dashed', borderRadius: 12, 
    overflow: 'hidden', marginBottom: 12 
  },
  uploadPlaceholder: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 4 },
  uploadCircle: { backgroundColor: '#e0f2fe', padding: 10, borderRadius: 30 },
  uploadTitle: { color: '#0284c7', fontWeight: 'bold', fontSize: 14 },
  uploadSub: { color: '#38bdf8', fontSize: 11 },
  uploadedImage: { width: '100%', height: '100%' },
  imageOverlay: { 
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, 
    backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center', gap: 4 
  },
  imageOverlayText: { color: '#fff', fontWeight: 'bold', fontSize: 13 },
  removeImageBtn: { alignSelf: 'center', marginBottom: 14 },
  removeImageText: { color: '#ef4444', fontSize: 12, fontWeight: '600' },

  inputGroup: { marginBottom: 14 },
  label: { fontSize: 13, fontWeight: '700', color: '#334155', marginBottom: 6 },
  labelWithAction: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  actionLink: { color: '#0284c7', fontSize: 12, fontWeight: 'bold' },
  input: { 
    backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#e2e8f0', 
    borderRadius: 10, padding: 12, fontSize: 14, color: '#0f172a' 
  },
  boldInput: { fontWeight: 'bold' },
  textArea: { height: 60, textAlignVertical: 'top' },
  
  noCatPrompt: { 
    padding: 12, backgroundColor: '#fef3c7', borderRadius: 10, 
    borderWidth: 1, borderColor: '#fde68a' 
  },
  noCatPromptText: { color: '#b45309', fontSize: 12, fontWeight: 'bold', textAlign: 'center' },

  chipScroll: { flexDirection: 'row', marginVertical: 2 },
  chip: { 
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, 
    backgroundColor: '#f1f5f9', marginRight: 8, borderWidth: 1, borderColor: '#e2e8f0' 
  },
  chipActive: { backgroundColor: '#0284c7', borderColor: '#0284c7' },
  chipText: { color: '#475569', fontWeight: '600', fontSize: 12 },
  chipTextActive: { color: '#fff', fontWeight: 'bold' },

  priceContainer: { 
    backgroundColor: '#f8fafc', padding: 12, borderRadius: 10, 
    borderWidth: 1, borderColor: '#e2e8f0', marginBottom: 14 
  },
  priceHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  priceGroupTitle: { fontSize: 12, fontWeight: 'bold', color: '#334155' },
  activeDiscountBadge: { backgroundColor: '#dcfce7', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  activeDiscountText: { fontSize: 10, fontWeight: 'bold', color: '#16a34a' },
  twoColRow: { flexDirection: 'row', gap: 10 },
  halfCol: { flex: 1 },
  subLabel: { fontSize: 11, color: '#64748b', fontWeight: '600', marginBottom: 4 },

  dietaryRow: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  dietBtn: { 
    flex: 1, padding: 10, borderRadius: 10, borderWidth: 1, 
    borderColor: '#e2e8f0', alignItems: 'center', flexDirection: 'row', 
    justifyContent: 'center', gap: 6, backgroundColor: '#f8fafc' 
  },
  dietBtnVeg: { backgroundColor: '#f0fdf4', borderColor: '#22c55e' },
  dietBtnNonVeg: { backgroundColor: '#fef2f2', borderColor: '#ef4444' },
  dietText: { fontWeight: '600', color: '#64748b', fontSize: 13 },
  
  switchRow: { 
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', 
    backgroundColor: '#f8fafc', padding: 12, borderRadius: 10, 
    marginBottom: 14, borderWidth: 1, borderColor: '#e2e8f0' 
  },
  labelItem: { fontSize: 13, fontWeight: '700', color: '#0f172a' },
  switchSub: { fontSize: 11, color: '#64748b', marginTop: 1 },

  saveBtn: { 
    backgroundColor: '#0284c7', padding: 14, borderRadius: 10, 
    alignItems: 'center', flexDirection: 'row', justifyContent: 'center', 
    gap: 8, marginTop: 6 
  },
  saveBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 15 },

  // Category Modal
  categoryModalBackdrop: { 
    flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', 
    justifyContent: 'center', alignItems: 'center', padding: 20 
  },
  categoryModalBox: { 
    backgroundColor: '#fff', width: '100%', maxWidth: 320, 
    borderRadius: 14, padding: 18, borderWidth: 1, borderColor: '#e2e8f0' 
  },
  catModalTitle: { fontSize: 16, fontWeight: 'bold', color: '#0f172a', marginBottom: 2 },
  catModalSub: { fontSize: 11, color: '#64748b', marginBottom: 14 },
  catModalInput: { 
    borderWidth: 1, borderColor: '#e2e8f0', backgroundColor: '#f8fafc', 
    borderRadius: 8, padding: 10, fontSize: 14, marginBottom: 14 
  },
  catModalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  catModalCancel: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 6 },
  catModalCancelText: { color: '#64748b', fontWeight: '600', fontSize: 13 },
  catModalSave: { backgroundColor: '#0284c7', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 6 },
  catModalSaveText: { color: '#fff', fontWeight: 'bold', fontSize: 13 }
});
