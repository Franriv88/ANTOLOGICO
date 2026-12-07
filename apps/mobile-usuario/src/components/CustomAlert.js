import { Modal, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { colors, spacing, radius } from '../lib/theme';

// vertical: apila los botones a lo ancho (para tres opciones o textos largos).
export default function CustomAlert({ visible, title, message, buttons = [], onClose, vertical = false }) {
  if (!visible) return null;

  return (
    <Modal transparent animationType="fade" visible={visible} onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          {title ? <Text style={styles.title}>{title}</Text> : null}
          {message ? <Text style={styles.message}>{message}</Text> : null}
          <View style={[styles.actions, vertical && styles.actionsVertical]}>
            {buttons.map((btn, i) => {
              const isDestructive = btn.style === 'destructive';
              const isCancel = btn.style === 'cancel';
              return (
                <TouchableOpacity
                  key={i}
                  style={[
                    styles.btn,
                    vertical && styles.btnVertical,
                    isDestructive && styles.btnDestructive,
                    isCancel && styles.btnCancel,
                    !isDestructive && !isCancel && styles.btnPrimary,
                  ]}
                  onPress={() => { onClose(); btn.onPress?.(); }}
                  activeOpacity={0.8}
                >
                  <Text style={[
                    styles.btnText,
                    isDestructive && styles.btnTextDestructive,
                    isCancel && styles.btnTextCancel,
                    !isDestructive && !isCancel && styles.btnTextPrimary,
                  ]}>
                    {btn.text}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(26,22,17,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    padding: spacing.xl,
    width: '100%',
    maxWidth: 320,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.15,
    shadowRadius: 24,
    elevation: 12,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.ink,
    marginBottom: spacing.sm,
  },
  message: {
    fontSize: 14,
    color: colors.inkMuted,
    lineHeight: 20,
    marginBottom: spacing.lg,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'flex-end',
  },
  actionsVertical: { flexDirection: 'column', alignItems: 'stretch' },
  btnVertical: { alignSelf: 'stretch' },
  btn: {
    paddingVertical: 10,
    paddingHorizontal: spacing.base,
    borderRadius: radius.md,
    minWidth: 80,
    alignItems: 'center',
  },
  btnPrimary: {
    backgroundColor: colors.primary,
  },
  btnTextPrimary: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '600',
  },
  btnDestructive: {
    backgroundColor: colors.red,
  },
  btnTextDestructive: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '600',
  },
  btnCancel: {
    backgroundColor: colors.surface100,
  },
  btnTextCancel: {
    color: colors.inkMuted,
    fontSize: 14,
    fontWeight: '600',
  },
  btnText: {},
});
