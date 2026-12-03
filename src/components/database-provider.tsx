import {
  Component,
  useCallback,
  useEffect,
  useState,
  type PropsWithChildren,
} from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SQLiteProvider } from 'expo-sqlite';

import { ThemedText } from '@/components/themed-text';
import { AppButton } from '@/components/ui/button';
import { Colors, Spacing } from '@/constants/theme';
import { initializeDatabase } from '@/database/initialize';

const DATABASE_NAME = 'ironlog.db';

function throwDatabaseError(error: Error): never {
  throw error;
}

function InitializedChildren({ children, onReady }: PropsWithChildren<{ onReady: () => void }>) {
  useEffect(() => {
    onReady();
  }, [onReady]);

  return <>{children}</>;
}

type DatabaseErrorBoundaryProps = PropsWithChildren<{ onRetry: () => void }>;
type DatabaseErrorBoundaryState = { error: Error | null };

class DatabaseErrorBoundary extends Component<
  DatabaseErrorBoundaryProps,
  DatabaseErrorBoundaryState
> {
  state: DatabaseErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): DatabaseErrorBoundaryState {
    return { error };
  }

  render() {
    if (this.state.error) {
      return <DatabaseErrorScreen error={this.state.error} onRetry={this.props.onRetry} />;
    }
    return this.props.children;
  }
}

function DatabaseLoadingScreen() {
  return (
    <View style={[StyleSheet.absoluteFill, styles.centered]}>
      <ActivityIndicator color={Colors.dark.accent} size="large" />
      <ThemedText type="subtitle">Opening IronLog</ThemedText>
      <ThemedText themeColor="textSecondary">Preparing your local training log…</ThemedText>
    </View>
  );
}

function DatabaseErrorScreen({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <View style={styles.centered}>
      <ThemedText type="title">Storage error</ThemedText>
      <ThemedText themeColor="textSecondary" style={styles.message}>
        IronLog could not open its local workout database. Your existing data has not been deleted.
      </ThemedText>
      <ThemedText type="code" themeColor="textSecondary" style={styles.message}>
        {error.message}
      </ThemedText>
      <AppButton label="Try Again" onPress={onRetry} style={styles.retry} />
    </View>
  );
}

export function DatabaseProvider({ children }: PropsWithChildren) {
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const handleReady = useCallback(() => setReady(true), []);
  const handleRetry = useCallback(() => {
    setReady(false);
    setAttempt((current) => current + 1);
  }, []);

  return (
    <View style={styles.container}>
      <DatabaseErrorBoundary key={attempt} onRetry={handleRetry}>
        <SQLiteProvider
          databaseName={DATABASE_NAME}
          onInit={initializeDatabase}
          onError={throwDatabaseError}>
          <InitializedChildren onReady={handleReady}>{children}</InitializedChildren>
        </SQLiteProvider>
        {ready ? null : <DatabaseLoadingScreen />}
      </DatabaseErrorBoundary>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  centered: {
    alignItems: 'center',
    backgroundColor: Colors.dark.background,
    flex: 1,
    gap: Spacing.three,
    justifyContent: 'center',
    padding: Spacing.four,
  },
  message: {
    textAlign: 'center',
  },
  retry: {
    alignSelf: 'stretch',
    maxWidth: 320,
  },
});
