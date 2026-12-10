import React from 'react';
import { View, TouchableOpacity, Text } from 'react-native';
import { ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useAuth } from '../store/AuthContext';
import { LoadingView } from '../components/LoadingView';
import { ErrorState } from '../components/ErrorState';
import { Button } from '../components/Button';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LoginScreen } from '../screens/auth/LoginScreen';
import { RegisterScreen } from '../screens/auth/RegisterScreen';
import { MainTabNavigator } from './MainTabNavigator';
import { LessonScreen } from '../screens/lessons/LessonScreen';
import { QuizScreen } from '../screens/quiz/QuizScreen';
import { QuizResultScreen } from '../screens/quiz/QuizResultScreen';
import { BookmarksScreen } from '../screens/bookmarks/BookmarksScreen';
import { CertificatesScreen } from '../screens/certificates/CertificatesScreen';

import { LanguageSelectionScreen } from '../screens/auth/LanguageSelectionScreen';
import { ForgotPasswordScreen } from '../screens/auth/ForgotPasswordScreen';
import { OtpVerificationScreen } from '../screens/auth/OtpVerificationScreen';
import { ResetPasswordScreen } from '../screens/auth/ResetPasswordScreen';
import { GamesScreen } from '../screens/games/GamesScreen';
import { SearchScreen } from '../screens/search/SearchScreen';
import { ProfileScreen } from '../screens/profile/ProfileScreen';
import { AIEmailWriterScreen } from '../screens/tools/AIEmailWriterScreen';
import { AIVoiceGeneratorScreen } from '../screens/tools/AIVoiceGeneratorScreen';
import { AIImageGeneratorScreen } from '../screens/tools/AIImageGeneratorScreen';
import { AICodeGeneratorScreen } from '../screens/tools/AICodeGeneratorScreen';
import { FullStackOverviewScreen } from '../screens/fullstack/FullStackOverviewScreen';
import { FullStackRoadmapScreen } from '../screens/fullstack/FullStackRoadmapScreen';
import { CurriculumModuleScreen } from '../screens/fullstack/CurriculumModuleScreen';
import { CurriculumWorkspaceScreen } from '../screens/fullstack/CurriculumWorkspaceScreen';
import { HtmlCourseScreen } from '../screens/fullstack/HtmlCourseScreen';
import { HtmlLessonScreen } from '../screens/fullstack/HtmlLessonScreen';
import { HtmlPlaygroundScreen } from '../screens/fullstack/HtmlPlaygroundScreen';
import { FullStackCertificateScreen } from '../screens/certificates/FullStackCertificateScreen';
import { CertificateVerificationScreen } from '../screens/certificates/CertificateVerificationScreen';
import { PromptEngineeringScreen } from '../screens/prompt/PromptEngineeringScreen';
import { PromptStageDetailScreen } from '../screens/prompt/PromptStageDetailScreen';
import { ContextEngineeringScreen } from '../screens/context/ContextEngineeringScreen';
import { ContextStageDetailScreen } from '../screens/context/ContextStageDetailScreen';
import { AIAutomationScreen } from '../screens/automation/AIAutomationScreen';
import { AIAutomationStageDetailScreen } from '../screens/automation/AIAutomationStageDetailScreen';
import { NotificationsScreen } from '../screens/notifications/NotificationsScreen';
import { SubscriptionPaywallScreen } from '../screens/subscription/SubscriptionPaywallScreen';

type RootStackParams = ParamListBase;
const Stack = createNativeStackNavigator<RootStackParams>();

export const RootNavigator = () => {
  const {
    isAuthenticated,
    isRestoringSession,
    isCheckingSubscription,
    hasActiveSubscription,
    sessionError,
    retrySession,
    logout,
  } = useAuth();

  if (isRestoringSession) {
    return <LoadingView message="Verifying session..." fullScreen />;
  }

  if (isAuthenticated && isCheckingSubscription) {
    return <LoadingView message="Checking your subscription..." fullScreen />;
  }

  if (sessionError) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: '#0B0F19', justifyContent: 'center' }}>
        <ErrorState style={{ flex: 1 }} message={sessionError} onRetry={retrySession} />
        <View style={{ paddingBottom: 40, alignItems: 'center' }}>
          <Button
            title="Sign in with another account"
            variant="ghost"
            size="medium"
            onPress={logout}
          />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      {!isAuthenticated ? (
        // Auth Stack
        <Stack.Group>
          <Stack.Screen name="Login" component={LoginScreen} />
          <Stack.Screen name="LanguageSelection" component={LanguageSelectionScreen} />
          <Stack.Screen name="Register" component={RegisterScreen} />
          <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
          <Stack.Screen name="OtpVerification" component={OtpVerificationScreen} />
          <Stack.Screen name="ResetPassword" component={ResetPasswordScreen} />
        </Stack.Group>
      ) : !hasActiveSubscription ? (
        // Subscription Gate: First-time / unpaid users see the 3-card plan popup immediately after login
        <Stack.Group>
          <Stack.Screen name="SubscriptionPaywall" component={SubscriptionPaywallScreen} />
        </Stack.Group>
      ) : (
        // App Main Stack
        <Stack.Group>
          <Stack.Screen name="MainTabs" component={MainTabNavigator} />
          <Stack.Screen name="Profile" component={ProfileScreen} />
          <Stack.Screen name="LanguageSelection" component={LanguageSelectionScreen} />
          <Stack.Screen name="Lesson" component={LessonScreen} />
          <Stack.Screen name="Quiz" component={QuizScreen} />
          <Stack.Screen name="QuizResult" component={QuizResultScreen} />
          <Stack.Screen name="Bookmarks" component={BookmarksScreen} />
          <Stack.Screen name="Notifications" component={NotificationsScreen} />
          <Stack.Screen name="Certificates" component={CertificatesScreen} />
          <Stack.Screen name="Games" component={GamesScreen} />
          <Stack.Screen name="Search" component={SearchScreen} />
          <Stack.Screen name="AIEmailWriter" component={AIEmailWriterScreen} />
          <Stack.Screen name="AIVoiceGenerator" component={AIVoiceGeneratorScreen} />
          <Stack.Screen name="AIImageGenerator" component={AIImageGeneratorScreen} />
          <Stack.Screen name="AICodeGenerator" component={AICodeGeneratorScreen} />
          <Stack.Screen name="FullStackOverview" component={FullStackOverviewScreen} />
          <Stack.Screen name="FullStackRoadmap" component={FullStackRoadmapScreen} />
          <Stack.Screen name="CurriculumModule" component={CurriculumModuleScreen} />
          <Stack.Screen name="CurriculumWorkspace" component={CurriculumWorkspaceScreen} />
          <Stack.Screen name="HtmlCourse" component={HtmlCourseScreen} />
          <Stack.Screen name="HtmlLesson" component={HtmlLessonScreen} />
          <Stack.Screen name="HtmlPlayground" component={HtmlPlaygroundScreen} />
          <Stack.Screen name="FullStackCertificate" component={FullStackCertificateScreen} />
          <Stack.Screen name="CertificateVerification" component={CertificateVerificationScreen} />
          <Stack.Screen name="PromptEngineering" component={PromptEngineeringScreen} />
          <Stack.Screen name="PromptStageDetail" component={PromptStageDetailScreen} />
          <Stack.Screen name="ContextEngineering" component={ContextEngineeringScreen} />
          <Stack.Screen name="ContextStageDetail" component={ContextStageDetailScreen} />
          <Stack.Screen name="AIAutomation" component={AIAutomationScreen} />
          <Stack.Screen name="AIAutomationStageDetail" component={AIAutomationStageDetailScreen} />
        </Stack.Group>
      )}
    </Stack.Navigator>
  );
};
