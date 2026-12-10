import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import WebView, { WebViewMessageEvent } from 'react-native-webview';
import { RazorpayOrderData, RazorpaySuccessPayload, User } from '../types';

interface RazorpayCheckoutModalProps {
  visible: boolean;
  order: RazorpayOrderData | null;
  user: User | null;
  onSuccess: (payload: RazorpaySuccessPayload) => void;
  onCancel: () => void;
  onError: (message: string) => void;
}

export const RazorpayCheckoutModal: React.FC<RazorpayCheckoutModalProps> = ({
  visible,
  order,
  user,
  onSuccess,
  onCancel,
  onError,
}) => {
  const [webLoading, setWebLoading] = useState(true);

  const checkoutHtml = useMemo(() => {
    if (!order) return '';

    const options = {
      key: order.keyId,
      amount: order.order?.amount ?? order.amount,
      currency: order.order?.currency ?? order.currency ?? 'INR',
      name: 'CrackWithAI',
      description: order.plan?.name || order.planName || 'CrackWithAI Pro Subscription',
      order_id: order.order?.id ?? order.orderId,
      prefill: {
        name: user?.fullName || user?.name || '',
        email: user?.email || '',
      },
      theme: {
        color: '#6366F1',
      },
    };

    const serializedOptions = JSON.stringify(options).replace(/</g, '\\u003c');

    return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0" />
  <title>CrackWithAI Razorpay Checkout</title>
  <style>
    body {
      margin: 0;
      min-height: 100vh;
      background: #0B0F19;
      color: #F8FAFC;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      display: flex;
      align-items: center;
      justify-content: center;
      text-align: center;
      padding: 24px;
      box-sizing: border-box;
    }
    .loader-box {
      max-width: 320px;
    }
    .spinner {
      width: 36px;
      height: 36px;
      margin: 0 auto 16px;
      border-radius: 50%;
      border: 3px solid rgba(255, 255, 255, 0.16);
      border-top-color: #818CF8;
      animation: spin 0.9s linear infinite;
    }
    @keyframes spin {
      to { transform: rotate(360deg); }
    }
    p {
      margin: 0;
      font-size: 14px;
      color: #CBD5E1;
      line-height: 1.5;
    }
  </style>
  <script src="https://checkout.razorpay.com/v1/checkout.js"></script>
</head>
<body>
  <div class="loader-box">
    <div class="spinner"></div>
    <p>Opening secure Razorpay checkout...</p>
  </div>
  <script>
    (function () {
      function postToApp(type, payload) {
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(JSON.stringify({ type: type, payload: payload }));
        }
      }

      function launchCheckout() {
        if (typeof window.Razorpay !== 'function') {
          postToApp('RAZORPAY_ERROR', { message: 'Unable to load Razorpay checkout. Please check your internet connection.' });
          return;
        }
        try {
          var opts = ${serializedOptions};
          opts.handler = function (response) {
            postToApp('RAZORPAY_SUCCESS', response);
          };
          opts.modal = {
            ondismiss: function () {
              postToApp('RAZORPAY_DISMISSED', {});
            }
          };
          var rzp = new window.Razorpay(opts);
          rzp.on('payment.failed', function (response) {
            var errMsg = (response && response.error && (response.error.description || response.error.reason)) || 'Payment failed. Please try another method.';
            postToApp('RAZORPAY_FAILED', { message: errMsg });
          });
          rzp.open();
        } catch (err) {
          postToApp('RAZORPAY_ERROR', { message: (err && err.message) || 'Failed to start Razorpay checkout.' });
        }
      }

      if (document.readyState === 'complete') {
        launchCheckout();
      } else {
        window.addEventListener('load', launchCheckout);
      }
    })();
  </script>
</body>
</html>`;
  }, [order, user]);

  const handleMessage = (event: WebViewMessageEvent) => {
    try {
      const data = JSON.parse(event.nativeEvent.data || '{}');
      if (data.type === 'RAZORPAY_SUCCESS' && data.payload?.razorpay_payment_id) {
        onSuccess(data.payload as RazorpaySuccessPayload);
        return;
      }
      if (data.type === 'RAZORPAY_DISMISSED') {
        onCancel();
        return;
      }
      if (data.type === 'RAZORPAY_FAILED' || data.type === 'RAZORPAY_ERROR') {
        onError(data.payload?.message || 'Payment failed. Please try again.');
      }
    } catch {
      // ignore non-JSON messages from third-party frames
    }
  };

  const handleShouldStartLoad = (request: { url: string }) => {
    const url = request?.url || '';
    if (
      url.startsWith('http://') ||
      url.startsWith('https://') ||
      url.startsWith('about:') ||
      url.startsWith('data:') ||
      url.startsWith('blob:')
    ) {
      return true;
    }

    Linking.openURL(url).catch(() => {});
    return false;
  };

  return (
    <Modal
      visible={visible && Boolean(order)}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onCancel}
    >
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <View>
            <Text style={styles.headerTitle}>Razorpay Secure Checkout</Text>
            {!!order?.plan && (
              <Text style={styles.headerSubtitle}>
                {order.plan.name} • {order.plan.displayPrice}
              </Text>
            )}
          </View>
          <TouchableOpacity onPress={onCancel} style={styles.closeBtn} activeOpacity={0.75}>
            <Text style={styles.closeBtnText}>Cancel</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.webviewWrap}>
          {!!checkoutHtml && (
            <WebView
              source={{ html: checkoutHtml, baseUrl: 'https://checkout.razorpay.com' }}
              originWhitelist={['*']}
              javaScriptEnabled={true}
              domStorageEnabled={true}
              thirdPartyCookiesEnabled={true}
              sharedCookiesEnabled={true}
              mixedContentMode="always"
              javaScriptCanOpenWindowsAutomatically={true}
              setSupportMultipleWindows={false}
              onLoadStart={() => setWebLoading(true)}
              onLoadEnd={() => setWebLoading(false)}
              onMessage={handleMessage}
              onShouldStartLoadWithRequest={handleShouldStartLoad}
              style={styles.webview}
            />
          )}

          {webLoading && (
            <View style={styles.loadingOverlay} pointerEvents="none">
              <ActivityIndicator size="large" color="#818CF8" />
              <Text style={styles.loadingText}>Connecting to Razorpay...</Text>
            </View>
          )}
        </View>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0B0F19',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)',
    backgroundColor: '#111827',
  },
  headerTitle: {
    color: '#F8FAFC',
    fontSize: 15,
    fontWeight: '700',
  },
  headerSubtitle: {
    color: '#94A3B8',
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  closeBtnText: {
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '600',
  },
  webviewWrap: {
    flex: 1,
    position: 'relative',
    backgroundColor: '#0B0F19',
  },
  webview: {
    flex: 1,
    backgroundColor: '#0B0F19',
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(11, 15, 25, 0.85)',
  },
  loadingText: {
    marginTop: 12,
    color: '#CBD5E1',
    fontSize: 13,
    fontWeight: '600',
  },
});
