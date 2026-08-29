/**
 * Parent Messages — parent ↔ warden chat thread.
 *
 * Architecture note (service-role constraint):
 * The web's openParentWardenConversation server fn uses supabaseAdmin (service role)
 * to find-or-create the conversation and upsert participants. On mobile, service
 * role is forbidden. Instead:
 *
 * 1. We list conversations the parent is a participant in, filtered to
 *    PARENT_WARDEN type for this student (via conversation_participants RLS).
 * 2. If no conversation exists yet, we show a "Start conversation" UI that
 *    calls the `open-parent-warden-chat` Edge Function (to be created, as it
 *    needs elevated access). Until then, new conversations must be initiated
 *    from the web portal.
 * 3. If a conversation exists, messages are read/sent via direct Supabase
 *    calls (RLS: msg_participant_read / msg_participant_insert policies).
 *
 * Realtime subscription refreshes the thread on new messages.
 */
import { useContext, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Send } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { EmptyState } from "@/components/EmptyState";
import { ParentChildContext } from "@/lib/parent";
import { supabase } from "@/lib/supabase";
import { colors } from "@/theme/colors";

// ─── Types ────────────────────────────────────────────────────────────────────

interface Msg {
  id: string;
  body: string | null;
  sender_user_id: string;
  sent_at: string;
  message_type: string;
}

interface ConversationRef {
  id: string;
  status: string;
}

// ─── Data helpers ─────────────────────────────────────────────────────────────

async function findConversation(
  studentId: string,
  userId: string,
): Promise<ConversationRef | null> {
  // Find an OPEN PARENT_WARDEN conversation for this student where the
  // current user is a participant. RLS (conv_participant_read) restricts to
  // conversations the user joined.
  const { data, error } = await supabase
    .from("conversation_participants")
    .select("conversations!inner(id, status, student_id, conversation_type)")
    .eq("user_id", userId)
    .eq("conversations.student_id", studentId)
    .eq("conversations.conversation_type", "PARENT_WARDEN")
    .eq("conversations.status", "OPEN")
    .limit(1)
    .maybeSingle();

  if (error || !data) return null;
  const conv = ((data as unknown) as { conversations: ConversationRef }).conversations;
  return conv ?? null;
}

// ─── Message bubble ───────────────────────────────────────────────────────────

function Bubble({ msg, currentUserId }: { msg: Msg; currentUserId: string }) {
  const mine = msg.sender_user_id === currentUserId;
  const time = new Date(msg.sent_at).toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });

  return (
    <View className={`mb-2 flex-row ${mine ? "justify-end" : "justify-start"}`}>
      <View
        className={`max-w-[80%] rounded-2xl px-3 py-2 ${
          mine ? "rounded-tr-sm bg-primary" : "rounded-tl-sm bg-card border border-border"
        }`}
      >
        <Text
          className={`text-sm ${mine ? "text-primary-foreground" : "text-foreground"}`}
        >
          {msg.body}
        </Text>
        <Text
          className={`mt-0.5 text-[10px] ${
            mine ? "text-primary-foreground/60" : "text-muted-foreground"
          }`}
        >
          {time}
        </Text>
      </View>
    </View>
  );
}

// ─── Thread view ──────────────────────────────────────────────────────────────

function ThreadView({
  conversationId,
  currentUserId,
}: {
  conversationId: string;
  currentUserId: string;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const scrollRef = useRef<ScrollView>(null);
  const [body, setBody] = useState("");

  const messagesQ = useQuery({
    queryKey: ["messages", conversationId],
    queryFn: async (): Promise<Msg[]> => {
      const { data, error } = await supabase
        .from("messages")
        .select("id, body, sender_user_id, sent_at, message_type")
        .eq("conversation_id", conversationId)
        .is("deleted_at", null)
        .order("sent_at", { ascending: true })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as Msg[];
    },
  });

  // Realtime subscription
  useEffect(() => {
    const channel = supabase
      .channel(`messages:${conversationId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        () => {
          qc.invalidateQueries({ queryKey: ["messages", conversationId] });
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [conversationId, qc]);

  // Mark read when conversation opens
  useEffect(() => {
    supabase
      .from("conversation_participants")
      .update({ last_read_at: new Date().toISOString() })
      .eq("conversation_id", conversationId)
      .eq("user_id", currentUserId)
      .then(() => null);
  }, [conversationId, currentUserId]);

  // Auto-scroll on new messages
  useEffect(() => {
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: false }), 100);
  }, [messagesQ.data?.length]);

  const send = useMutation({
    mutationFn: async () => {
      const trimmed = body.trim();
      if (!trimmed) return;
      // Fetch tenant_id + property_id from conversation
      const { data: conv } = await supabase
        .from("conversations")
        .select("tenant_id, property_id")
        .eq("id", conversationId)
        .maybeSingle();
      if (!conv) throw new Error("Conversation not found");
      const { error } = await supabase.from("messages").insert({
        conversation_id: conversationId,
        tenant_id: conv.tenant_id,
        property_id: conv.property_id,
        sender_user_id: currentUserId,
        message_type: "TEXT",
        body: trimmed,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      setBody("");
      qc.invalidateQueries({ queryKey: ["messages", conversationId] });
    },
  });

  return (
    <KeyboardAvoidingView
      className="flex-1"
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={90}
    >
      <ScrollView
        ref={scrollRef}
        className="flex-1 px-4"
        contentContainerStyle={{ paddingTop: 12, paddingBottom: 8 }}
        showsVerticalScrollIndicator={false}
      >
        {messagesQ.isLoading ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : (messagesQ.data ?? []).length === 0 ? (
          <View className="items-center py-8">
            <Text className="text-sm text-muted-foreground">
              {t("parent.messages.startPrompt")}
            </Text>
          </View>
        ) : (
          (messagesQ.data ?? []).map((m) => (
            <Bubble key={m.id} msg={m} currentUserId={currentUserId} />
          ))
        )}
      </ScrollView>

      {/* Input bar */}
      <View className="flex-row items-end gap-2 border-t border-border bg-card px-4 pb-4 pt-3">
        <TextInput
          className="flex-1 rounded-2xl border border-border bg-background px-4 py-2.5 text-sm text-foreground"
          placeholder={t("parent.messages.placeholder")}
          placeholderTextColor={colors.mutedForeground}
          value={body}
          onChangeText={setBody}
          multiline
          maxLength={4000}
          returnKeyType="send"
          onSubmitEditing={() => body.trim() && send.mutate()}
        />
        <TouchableOpacity
          className={`h-10 w-10 items-center justify-center rounded-full ${
            body.trim() ? "bg-primary" : "bg-default"
          }`}
          onPress={() => send.mutate()}
          disabled={!body.trim() || send.isPending}
          accessibilityRole="button"
          accessibilityLabel={t("parent.messages.send")}
        >
          {send.isPending ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Send
              size={16}
              color={body.trim() ? "#fff" : colors.mutedForeground}
              strokeWidth={2}
            />
          )}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

// ─── Main screen ──────────────────────────────────────────────────────────────

export default function ParentMessagesScreen() {
  const { t } = useTranslation();
  const ctx = useContext(ParentChildContext);

  if (!ctx?.child) {
    return (
      <EmptyState
        title={t("parent.noChildren")}
        description={t("parent.noChildrenDesc")}
      />
    );
  }

  const { child, userId } = ctx;

  const convQ = useQuery({
    queryKey: ["pw-conversation", child.student_id, userId],
    queryFn: () => findConversation(child.student_id, userId),
    staleTime: 30_000,
  });

  if (convQ.isLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (convQ.error) {
    return (
      <View className="flex-1 items-center justify-center bg-background px-8">
        <Text className="text-center text-sm text-muted-foreground">
          {t("common.errorGeneric")}
        </Text>
      </View>
    );
  }

  if (!convQ.data) {
    // No conversation yet — user must start from web portal until
    // the `open-parent-warden-chat` Edge Function is deployed.
    return (
      <View className="flex-1 items-center justify-center bg-background px-8">
        <View className="rounded-2xl border border-border bg-card p-6 items-center">
          <Text className="text-base font-semibold text-foreground mb-2">
            {t("parent.messages.noConversationTitle")}
          </Text>
          <Text className="text-sm text-center text-muted-foreground">
            {t("parent.messages.noConversationDesc")}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View className="flex-1 bg-background">
      {/* Student context strip */}
      <View className="border-b border-border bg-card px-4 py-2">
        <Text className="text-xs font-semibold text-foreground">{child.student_name}</Text>
        <Text className="text-xs text-muted-foreground">{child.property_name}</Text>
      </View>

      <ThreadView conversationId={convQ.data.id} currentUserId={userId} />
    </View>
  );
}
