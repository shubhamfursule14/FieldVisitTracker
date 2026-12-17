/* eslint-env jest */

jest.mock('react-native-image-picker', () => ({
  launchCamera: jest.fn(async () => ({ didCancel: true })),
  launchImageLibrary: jest.fn(async () => ({ didCancel: true })),
}));

jest.mock(
  '@react-native-community/netinfo',
  () => require('@react-native-community/netinfo/jest/netinfo-mock.js'),
);

jest.mock('react-native-mmkv', () => {
  return {
    createMMKV: (config = { id: 'mock-mmkv' }) => {
      const store = new Map();
      return {
        id: config.id,
        getString: key => store.get(key),
        set: (key, value) => {
          store.set(key, String(value));
        },
        remove: key => store.delete(key),
        contains: key => store.has(key),
        getAllKeys: () => Array.from(store.keys()),
        clearAll: () => store.clear(),
      };
    },
  };
});

jest.mock('react-native-safe-area-context', () => {
  const React = require('react');
  const defaultInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  const defaultFrame = { x: 0, y: 0, width: 390, height: 844 };
  const SafeAreaInsetsContext = React.createContext(defaultInsets);
  const SafeAreaFrameContext = React.createContext(defaultFrame);

  return {
    SafeAreaInsetsContext,
    SafeAreaFrameContext,
    SafeAreaContext: SafeAreaInsetsContext,
    SafeAreaConsumer: SafeAreaInsetsContext.Consumer,
    SafeAreaProvider: ({ children }) =>
      React.createElement(
        SafeAreaFrameContext.Provider,
        { value: defaultFrame },
        React.createElement(
          SafeAreaInsetsContext.Provider,
          { value: defaultInsets },
          children,
        ),
      ),
    SafeAreaView: ({ children }) =>
      React.createElement(React.Fragment, null, children),
    useSafeAreaInsets: () => defaultInsets,
    useSafeAreaFrame: () => defaultFrame,
    initialWindowMetrics: { insets: defaultInsets, frame: defaultFrame },
  };
});
