import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import TableView from './TableView';
import AdminMenu from './AdminMenu';
import BillsView from './BillsView';
import { useAppTheme } from '../theme';

export default function ManageHub() {
  const { colors } = useAppTheme();
  const [subTab, setSubTab] = useState<'tables' | 'menu' | 'bills'>('tables');

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      {/* Segmented Top Switcher */}
      <View style={[styles.switcherWrap, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <View style={[styles.switcherTrack, { backgroundColor: colors.surfaceAlt }]}>
          <TouchableOpacity
            style={[styles.switchBtn, subTab === 'tables' && [styles.switchBtnActive, { backgroundColor: colors.surface }]]}
            onPress={() => setSubTab('tables')}
            activeOpacity={0.8}
          >
            <Feather
              name="layout"
              size={15}
              color={subTab === 'tables' ? colors.primary : colors.textMuted}
            />
            <Text style={[styles.switchText, { color: subTab === 'tables' ? colors.text : colors.textMuted }]}>
              Tables
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.switchBtn, subTab === 'menu' && [styles.switchBtnActive, { backgroundColor: colors.surface }]]}
            onPress={() => setSubTab('menu')}
            activeOpacity={0.8}
          >
            <Feather
              name="coffee"
              size={15}
              color={subTab === 'menu' ? colors.primary : colors.textMuted}
            />
            <Text style={[styles.switchText, { color: subTab === 'menu' ? colors.text : colors.textMuted }]}>
              Menu
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.switchBtn, subTab === 'bills' && [styles.switchBtnActive, { backgroundColor: colors.surface }]]}
            onPress={() => setSubTab('bills')}
            activeOpacity={0.8}
          >
            <Feather
              name="file-text"
              size={15}
              color={subTab === 'bills' ? colors.primary : colors.textMuted}
            />
            <Text style={[styles.switchText, { color: subTab === 'bills' ? colors.text : colors.textMuted }]}>
              Bills
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Active Sub-Screen */}
      <View style={styles.content}>
        {subTab === 'tables' ? <TableView /> : subTab === 'menu' ? <AdminMenu /> : <BillsView />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' },
  switcherWrap: {
    backgroundColor: '#fff',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  switcherTrack: {
    flexDirection: 'row',
    backgroundColor: '#f1f5f9',
    borderRadius: 12,
    padding: 3,
    gap: 4,
  },
  switchBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 10,
  },
  switchBtnActive: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  switchText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#64748b',
  },
  switchTextActive: {
    color: '#0f172a',
  },
  content: { flex: 1 },
});
