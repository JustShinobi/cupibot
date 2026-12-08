export interface Translations {
  brand: {
    tagline: string;
    sidebarFooter: string;
  };
  nav: {
    run: string;
    summary: string;
    env: string;
    configs: string;
    data: string;
    setup: string;
    primaryAriaLabel: string;
  };
  sidebar: {
    soundOn: string;
    soundOff: string;
    muteTitle: string;
    unmuteTitle: string;
    languageGroupLabel: string;
  };
  repo: {
    badge: string;
    title: string;
    lead: string;
    cta: string;
    button: string;
  };
  preloadError: {
    title: string;
    descriptionPrefix: string;
  };
  errorBoundary: {
    title: string;
    hint: string;
  };
  bootstrapBar: {
    installing: string;
  };
  dashboard: {
    title: string;
    subtitle: string;
    loginTitle: string;
    loginHelp: string;
    sessionSaved: string;
    noSession: string;
    loginHere: string;
    loginActiveHintPrefix: string;
    loginActiveHintAction: string;
    waitingLogin: string;
    startLogin: string;
    finishLogin: string;
    systemStatusTitle: string;
    ready: string;
    pending: string;
    geminiReady: string;
    geminiMissingKey: string;
    geminiMissingModel: string;
    executionModeTitle: string;
    running: string;
    runButton: string;
    stopButton: string;
    liveProgressTitle: string;
    swipesUnit: string;
    likesLabel: string;
    matchesLabel: string;
    filteredLabel: string;
    liveLogsTitle: string;
    emptyLogs: string;
    modes: {
      tinderSwipeLabel: string;
      tinderSwipeDesc: string;
      tinderChatLabel: string;
      tinderChatDesc: string;
      bumbleSwipeLabel: string;
      bumbleSwipeDesc: string;
      tinderSwipeChatLabel: string;
      tinderSwipeChatDesc: string;
      tinderAnalysisLabel: string;
      tinderAnalysisDesc: string;
    };
  };
  summary: {
    title: string;
    emptySubtitle: string;
    emptyStrong: string;
    emptyHintPrefix: string;
    sessionSubtitle: (mode: string, seconds: number) => string;
    statusLabel: string;
    okDescription: string;
    errorDescription: string;
    swipeStatsTitle: string;
    swipes: string;
    likes: string;
    passes: string;
    matches: string;
    messages: string;
    filtered: string;
    filterBreakdownTitle: string;
    filterStageHeader: string;
    filterCountHeader: string;
    filterStages: Record<string, string>;
    chatTitle: string;
    cycles: string;
    replies: string;
    analysisTitle: string;
    syncedConversations: string;
    conversations: string;
    replyRate: string;
    instagrams: string;
  };
  envPage: {
    title: string;
    subtitle: string;
    saveButton: string;
    savedOk: string;
    savedWithErrors: string;
    providerSectionTitle: string;
    providerLegend: string;
    ollamaOptionTitle: string;
    ollamaOptionDesc: string;
    geminiOptionTitle: string;
    geminiOptionDesc: string;
    geminiApiKeyLabel: string;
    geminiApiKeyHint: string;
    loadModelsButton: string;
    loadingModelsButton: string;
    modelsLoadedStatus: (count: number) => string;
    selectModelPlaceholder: string;
    enterKeyToLoadModels: string;
    geminiSwipeModelLabel: string;
    geminiChatModelLabel: string;
    geminiThinkingLevelLabel: string;
    geminiThinkingLevelHint: string;
    thinkingLevels: {
      default: string;
      minimal: string;
      low: string;
      medium: string;
      high: string;
      xhigh: string;
    };
    allVariablesTitle: string;
    keyLabel: string;
    valueLabel: string;
    showSecret: string;
    hideSecret: string;
  };
  jsonPage: {
    title: string;
    subtitle: string;
    editorLabel: string;
    saveButton: string;
    savedOk: string;
    savedWithErrors: string;
  };
  dataPage: {
    title: string;
    tabs: {
      conversations: string;
      instagrams: string;
      unmatches: string;
      runtime: string;
      analysis: string;
    };
    headers: {
      name: string;
      messages: string;
      handle: string;
      date: string;
      lastMessage: string;
      total: string;
      question: string;
      answer: string;
      askedBy: string;
    };
    pendingAnswer: string;
    noReportYet: string;
  };
  setupPage: {
    title: string;
    subtitle: string;
    dataDirTitle: string;
    copyConfigsButton: string;
    installingButton: string;
    installDepsButton: string;
    verifyButton: string;
    copiedMessage: string;
    bootstrapDoneMessage: string;
    autoDepsTitle: string;
    bullets: [string, string, string, string];
  };
}
