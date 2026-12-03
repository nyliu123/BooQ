// AI 服务模块 - 处理大模型 API 调用

#![allow(dead_code)]

use anyhow::{anyhow, Result};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::time::Duration;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatMessage {
    pub role: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatRequest {
    pub model: String,
    pub messages: Vec<ChatMessage>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub temperature: Option<f32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub max_tokens: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stream: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatChoice {
    pub index: u32,
    pub message: ChatMessage,
    pub finish_reason: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatResponse {
    pub id: String,
    pub object: String,
    pub created: u64,
    pub model: String,
    pub choices: Vec<ChatChoice>,
}

#[derive(Debug, Clone)]
pub struct AIService {
    client: Client,
    api_url: String,
    api_key: String,
    model_name: String,
}

#[derive(Default)]
struct StreamToolCall {
    id: String,
    name: String,
    arguments: String,
}

#[derive(Default)]
struct StreamReply {
    content: String,
    reasoning: String,
    calls: BTreeMap<u64, StreamToolCall>,
    finish: bool,
}

impl StreamReply {
    fn consume(&mut self, data: &str, on_text: &mut impl FnMut(&str)) -> Result<bool> {
        if data == "[DONE]" { return Ok(true); }
        let chunk: Value = serde_json::from_str(data)?;
        if chunk.get("error").is_some() { return Err(anyhow!("模型流式响应返回错误")); }
        let choice = &chunk["choices"][0];
        match choice["finish_reason"].as_str() {
            Some("stop" | "tool_calls") => self.finish = true,
            Some("length") => return Err(anyhow!("模型回复超过输出上限")),
            Some("content_filter") => return Err(anyhow!("模型回复被服务商过滤")),
            _ => {}
        }
        let delta = &choice["delta"];
        if let Some(text) = delta["reasoning_content"].as_str() { self.reasoning.push_str(text); }
        if let Some(calls) = delta["tool_calls"].as_array() {
            for call in calls {
                let index = call["index"].as_u64().ok_or_else(|| anyhow!("工具调用缺少流式序号"))?;
                let entry = self.calls.entry(index).or_default();
                if let Some(id) = call["id"].as_str() { entry.id = id.into(); }
                if let Some(name) = call["function"]["name"].as_str() { entry.name.push_str(name); }
                if let Some(args) = call["function"]["arguments"].as_str() { entry.arguments.push_str(args); }
            }
        }
        if let Some(text) = delta["content"].as_str().filter(|text| !text.is_empty()) {
            self.content.push_str(text);
            if self.calls.is_empty() { on_text(text); }
        }
        Ok(false)
    }

    fn into_message(self) -> Value {
        let content = if self.content.is_empty() { Value::Null } else { json!(self.content) };
        let mut message = json!({"role":"assistant", "content":content});
        if !self.reasoning.is_empty() { message["reasoning_content"] = json!(self.reasoning); }
        if !self.calls.is_empty() {
            let calls: Vec<_> = self.calls.into_values().map(|call| json!({
                "id": call.id, "type": "function",
                "function": {"name": call.name, "arguments": call.arguments}
            })).collect();
            message["tool_calls"] = json!(calls);
        }
        message
    }
}

async fn read_chat_stream(mut response: reqwest::Response, mut on_text: impl FnMut(&str)) -> Result<Value> {
    let mut reply = StreamReply::default();
    let mut bytes = Vec::new();
    let mut event = String::new();
    while let Some(chunk) = response.chunk().await? {
        bytes.extend_from_slice(&chunk);
        let mut lines = bytes.split_inclusive(|byte| *byte == b'\n');
        let mut consumed = 0;
        for line in &mut lines {
            if !line.ends_with(b"\n") { break; }
            consumed += line.len();
            let line = std::str::from_utf8(line)?.trim_end_matches(['\r', '\n']);
            if let Some(data) = line.strip_prefix("data:") {
                if !event.is_empty() { event.push('\n'); }
                event.push_str(data.strip_prefix(' ').unwrap_or(data));
            } else if line.is_empty() && !event.is_empty() {
                if reply.consume(&event, &mut on_text)? { return Ok(reply.into_message()); }
                event.clear();
            }
        }
        bytes.drain(..consumed);
    }
    if !reply.finish { return Err(anyhow!("模型回复流在完成前中断")); }
    Ok(reply.into_message())
}

impl AIService {
    pub fn is_deepseek(&self) -> bool {
        reqwest::Url::parse(&self.api_url).ok().and_then(|url| url.host_str().map(str::to_owned)).as_deref() == Some("api.deepseek.com")
    }

    pub fn accepts_page_images(&self) -> bool {
        !self.is_deepseek() || matches!(self.model_name.as_str(), "deepseek-flash" | "deepseek-v4-flash" | "deepseek-v4-flash-vision-exp")
    }

    pub async fn stream_chat(
        &self, messages: &[Value], tools: &[Value], required_tool: Option<&str>, on_text: impl FnMut(&str),
    ) -> Result<Value> {
        let mut request = json!({"model": self.model_name, "messages": messages, "max_tokens": 4096, "stream": true});
        if !tools.is_empty() {
            request["tools"] = json!(tools);
        }
        if let Some(name) = required_tool {
            request["tool_choice"] = json!({"type":"function","function":{"name":name}});
        }
        if self.is_deepseek() && (messages.iter().any(|message| message["role"] == "tool") || !tools.is_empty()) {
            request["thinking"] = json!({"type": "disabled"});
        }
        let response = self.client.post(&self.api_url).bearer_auth(&self.api_key).json(&request).send().await?;
        let status = response.status();
        if !status.is_success() {
            let body: Value = response.json().await.unwrap_or(Value::Null);
            let detail = body["error"]["message"].as_str().unwrap_or("").to_ascii_lowercase();
            let image_error = matches!(status.as_u16(), 400 | 415 | 422)
                && (detail.contains("image") || detail.contains("multimodal") || detail.contains("vision")
                    || (detail.contains("content") && (detail.contains("string") || detail.contains("array"))))
                && ["support", "invalid", "not allowed", "only", "must be", "expected"].iter().any(|word| detail.contains(word));
            if image_error { return Err(ImageInputRejected.into()); }
            return Err(anyhow!("模型请求失败（HTTP {}）", status.as_u16()));
        }
        read_chat_stream(response, on_text).await
    }
    pub fn new(api_url: &str, api_key: &str, model_name: &str) -> Self {
        let client = Client::builder()
            .timeout(Duration::from_secs(120))
            .build()
            .unwrap();

        Self {
            client,
            api_url: api_url.to_string(),
            api_key: api_key.to_string(),
            model_name: model_name.to_string(),
        }
    }

    /// 发送聊天请求
    pub async fn chat(&self, messages: Vec<ChatMessage>) -> Result<String> {
        let request = ChatRequest {
            model: self.model_name.clone(),
            messages,
            temperature: Some(0.7),
            max_tokens: Some(4096),
            stream: Some(false),
        };

        let response = self
            .client
            .post(&self.api_url)
            .header("Authorization", format!("Bearer {}", self.api_key))
            .header("Content-Type", "application/json")
            .json(&request)
            .send()
            .await?;

        if !response.status().is_success() {
            let error_text = response.text().await?;
            return Err(anyhow!("API 请求失败: {}", error_text));
        }

        let chat_response: ChatResponse = response.json().await?;
        
        if let Some(choice) = chat_response.choices.first() {
            Ok(choice.message.content.clone())
        } else {
            Err(anyhow!("API 返回空响应"))
        }
    }

    /// 分析文本中的例题
    pub async fn analyze_examples(&self, text: &str) -> Result<String> {
        let system_prompt = r#"你是一个专业的教育内容分析助手。请分析以下文本，识别出其中的例题（带有完整答案或解析的题目）。

对于每道例题，请提取：
1. 题目内容
2. 答案或解析
3. 涉及的知识点
4. 所属章节（如果能识别）

请以 JSON 格式返回结果：
{
  "examples": [
    {
      "question": "题目内容",
      "answer": "答案内容",
      "analysis": "详细解析",
      "knowledge_points": ["知识点1", "知识点2"],
      "chapter": "章节名称",
      "section": "小节名称"
    }
  ]
}"#;

        let messages = vec![
            ChatMessage {
                role: "system".to_string(),
                content: system_prompt.to_string(),
            },
            ChatMessage {
                role: "user".to_string(),
                content: format!("请分析以下文本中的例题：\n\n{}", text),
            },
        ];

        self.chat(messages).await
    }

    /// 分析文本中的课后习题
    pub async fn analyze_exercises(&self, text: &str, context: &str) -> Result<String> {
        let system_prompt = r#"你是一个专业的教育内容分析助手。请分析以下文本，识别出其中的课后习题（没有答案的练习题）。

参考以下知识点和例题上下文来解答这些题目。

对于每道习题，请提取并生成：
1. 题目内容
2. 详细答案（根据知识点和例题推理）
3. 解题思路分析
4. 涉及的知识点
5. 所属章节（如果能识别）

请以 JSON 格式返回结果：
{
  "exercises": [
    {
      "question": "题目内容",
      "answer": "生成的答案",
      "analysis": "详细解析",
      "knowledge_points": ["知识点1", "知识点2"],
      "chapter": "章节名称",
      "section": "小节名称"
    }
  ]
}"#;

        let messages = vec![
            ChatMessage {
                role: "system".to_string(),
                content: system_prompt.to_string(),
            },
            ChatMessage {
                role: "user".to_string(),
                content: format!(
                    "参考上下文：\n{}\n\n请分析以下文本中的课后习题并给出答案：\n\n{}",
                    context, text
                ),
            },
        ];

        self.chat(messages).await
    }

    /// 生成题目答案
    pub async fn generate_answer(&self, question: &str, context: &str) -> Result<String> {
        let system_prompt = r#"你是一个专业的教育内容分析助手。请根据提供的知识点和上下文，为给定的题目生成详细的答案和解析。

请以 JSON 格式返回结果：
{
  "answer": "简洁的答案",
  "analysis": "详细的解题步骤和思路分析",
  "knowledge_points": ["涉及的知识点"]
}"#;

        let messages = vec![
            ChatMessage {
                role: "system".to_string(),
                content: system_prompt.to_string(),
            },
            ChatMessage {
                role: "user".to_string(),
                content: format!(
                    "参考知识点和上下文：\n{}\n\n请为以下题目生成答案：\n\n{}",
                    context, question
                ),
            },
        ];

        self.chat(messages).await
    }

    /// 提取章节结构
    pub async fn extract_structure(&self, text: &str) -> Result<String> {
        let system_prompt = r#"你是一个专业的教育内容分析助手。请分析以下文本，识别出章节结构和主要知识点。

请以 JSON 格式返回结果：
{
  "chapters": [
    {
      "name": "章节名称",
      "sections": [
        {
          "name": "小节名称",
          "knowledge_points": ["知识点1", "知识点2"]
        }
      ]
    }
  ]
}"#;

        let messages = vec![
            ChatMessage {
                role: "system".to_string(),
                content: system_prompt.to_string(),
            },
            ChatMessage {
                role: "user".to_string(),
                content: format!("请分析以下文本的章节结构：\n\n{}", text),
            },
        ];

        self.chat(messages).await
    }
}

#[derive(Debug)]
pub struct ImageInputRejected;

impl std::fmt::Display for ImageInputRejected {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str("模型拒绝接收页面图片")
    }
}

impl std::error::Error for ImageInputRejected {}

/// 测试模型连接
impl AIService {
    pub async fn test_connection(&self) -> Result<String> {
        let messages = vec![
            ChatMessage {
                role: "user".to_string(),
                content: "Hello, this is a test message. Please respond with 'OK'.".to_string(),
            },
        ];

        let request = ChatRequest {
            model: self.model_name.clone(),
            messages,
            temperature: Some(0.1),
            max_tokens: Some(50),
            stream: Some(false),
        };

        let response = self
            .client
            .post(&self.api_url)
            .header("Authorization", format!("Bearer {}", self.api_key))
            .header("Content-Type", "application/json")
            .json(&request)
            .send()
            .await?;

        if !response.status().is_success() {
            let error_text = response.text().await?;
            return Err(anyhow!("API 请求失败: {}", error_text));
        }

        let chat_response: ChatResponse = response.json().await?;
        
        if let Some(choice) = chat_response.choices.first() {
            Ok(choice.message.content.clone())
        } else {
            Err(anyhow!("API 返回空响应"))
        }
    }
}

/// 创建 AI 服务实例
pub fn create_ai_service(api_url: &str, api_key: &str, model_name: &str) -> AIService {
    AIService::new(api_url, api_key, model_name)
}
