import { ImageSourcePropType } from 'react-native';

export type PreviewMode = 'html' | 'js' | 'console';

export interface CodeLanguageSpec {
  id: string;
  name: string;
  ext: string;
  mimeType: string;
  framework: string;
  tagline: string;
  accentColor: string;
  badgeBg: string;
  logo: ImageSourcePropType;
  previewMode: PreviewMode;
  starterFileName: string;
  starterCode: string;
  starterOutput: string;
  starterExplanation: string;
}

export const HERO_CODE_GENERATOR_BANNER: ImageSourcePropType = require('../../assets/codegen-logos/hero_code_generator.jpg');

export const CODE_LANGUAGES: CodeLanguageSpec[] = [
  {
    id: 'python',
    name: 'Python',
    ext: 'py',
    mimeType: 'text/x-python',
    framework: 'Python 3',
    tagline: 'AI, Scripts & Automation',
    accentColor: '#3776AB',
    badgeBg: '#EBF5FF',
    logo: require('../../assets/codegen-logos/python.png'),
    previewMode: 'console',
    starterFileName: 'hello_world.py',
    starterCode: `def hello_world():
    print("Hello, CrackWithAI!")

if __name__ == "__main__":
    hello_world()`,
    starterOutput: 'Hello, CrackWithAI!',
    starterExplanation: 'Defines hello_world() and executes it safely inside the standard Python __main__ entry guard.',
  },
  {
    id: 'javascript',
    name: 'JavaScript',
    ext: 'js',
    mimeType: 'application/javascript',
    framework: 'ES6+ JavaScript',
    tagline: 'Web & Interactive Logic',
    accentColor: '#CA8A04',
    badgeBg: '#FEFCE8',
    logo: require('../../assets/codegen-logos/javascript.png'),
    previewMode: 'js',
    starterFileName: 'hello_world.js',
    starterCode: `function greetDeveloper(name = "CrackWithAI") {
  const message = \`Hello, \${name}! Ready to build.\`;
  console.log(message);
  return message;
}

greetDeveloper();`,
    starterOutput: 'Hello, CrackWithAI! Ready to build.',
    starterExplanation: 'ES6+ function with default parameter, template literal formatting, and live console execution.',
  },
  {
    id: 'typescript',
    name: 'TypeScript',
    ext: 'ts',
    mimeType: 'text/typescript',
    framework: 'TypeScript',
    tagline: 'Type-Safe Applications',
    accentColor: '#3178C6',
    badgeBg: '#EFF6FF',
    logo: require('../../assets/codegen-logos/typescript.png'),
    previewMode: 'console',
    starterFileName: 'solution.ts',
    starterCode: `interface TaskResult {
  status: 'ready' | 'done';
  message: string;
}

export function buildGreeting(user: string): TaskResult {
  return {
    status: 'ready',
    message: \`Welcome, \${user}!\`,
  };
}

console.log(buildGreeting('Developer'));`,
    starterOutput: '{ status: "ready", message: "Welcome, Developer!" }',
    starterExplanation: 'Strongly-typed TypeScript interface and helper function guaranteeing compile-time safety.',
  },
  {
    id: 'react-native',
    name: 'React Native',
    ext: 'tsx',
    mimeType: 'text/tsx',
    framework: 'React Native',
    tagline: 'iOS & Android UI Components',
    accentColor: '#0284C7',
    badgeBg: '#F0F9FF',
    logo: require('../../assets/codegen-logos/react.png'),
    previewMode: 'console',
    starterFileName: 'ActionCard.tsx',
    starterCode: `import React, { useState } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';

export const ActionCard = () => {
  const [count, setCount] = useState(0);
  return (
    <View>
      <Text>Clicks: {count}</Text>
      <TouchableOpacity onPress={() => setCount(c => c + 1)}>
        <Text>Tap Me</Text>
      </TouchableOpacity>
    </View>
  );
};`,
    starterOutput: 'Rendered <ActionCard /> with interactive counter state (initial clicks: 0).',
    starterExplanation: 'Stateful React Native functional component using useState hooks and TouchableOpacity.',
  },
  {
    id: 'html-css',
    name: 'HTML/CSS',
    ext: 'html',
    mimeType: 'text/html',
    framework: 'HTML5 & CSS3',
    tagline: 'Live Web Pages & Forms',
    accentColor: '#EA580C',
    badgeBg: '#FFF7ED',
    logo: require('../../assets/codegen-logos/htmlcss.png'),
    previewMode: 'html',
    starterFileName: 'index.html',
    starterCode: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <style>
    body { font-family: system-ui; display: grid; place-items: center; min-height: 90vh; background: #f5f3ff; }
    .card { background: #fff; padding: 24px; border-radius: 16px; box-shadow: 0 10px 30px rgba(109,40,217,0.12); text-align: center; }
    button { margin-top: 12px; background: #6d28d9; color: #fff; border: 0; padding: 10px 18px; border-radius: 10px; font-weight: 700; }
  </style>
</head>
<body>
  <div class="card">
    <h2>CrackWithAI Live UI</h2>
    <p>Tap Preview to interact live!</p>
    <button onclick="this.innerText='Clicked!'">Run Action</button>
  </div>
</body>
</html>`,
    starterOutput: 'Interactive HTML5 & CSS3 card page rendered inside Live WebView Preview.',
    starterExplanation: 'Self-contained HTML5 + CSS3 card with interactive DOM button handler.',
  },
  {
    id: 'nodejs',
    name: 'Node.js',
    ext: 'js',
    mimeType: 'application/javascript',
    framework: 'Node.js',
    tagline: 'Backend APIs & Services',
    accentColor: '#15803D',
    badgeBg: '#F0FDF4',
    logo: require('../../assets/codegen-logos/nodejs.png'),
    previewMode: 'console',
    starterFileName: 'server.js',
    starterCode: `const express = require('express');
const app = express();

app.get('/api/status', (req, res) => {
  res.json({ success: true, service: 'CrackWithAI API' });
});

app.listen(3000, () => {
  console.log('Server running on port 3000');
});`,
    starterOutput: 'Server running on port 3000\nGET /api/status -> {"success":true,"service":"CrackWithAI API"}',
    starterExplanation: 'Lightweight Express.js REST endpoint returning JSON health status.',
  },
  {
    id: 'java',
    name: 'Java',
    ext: 'java',
    mimeType: 'text/x-java-source',
    framework: 'Java 17',
    tagline: 'OOP & Enterprise Apps',
    accentColor: '#DC2626',
    badgeBg: '#FEF2F2',
    logo: require('../../assets/codegen-logos/java.png'),
    previewMode: 'console',
    starterFileName: 'Main.java',
    starterCode: `public class Main {
    public static void greet(String platform) {
        System.out.println("Hello, " + platform + "!");
    }

    public static void main(String[] args) {
        greet("CrackWithAI");
    }
}`,
    starterOutput: 'Hello, CrackWithAI!',
    starterExplanation: 'Java 17 class with static greet helper method and main entrypoint.',
  },
  {
    id: 'cpp',
    name: 'C++',
    ext: 'cpp',
    mimeType: 'text/x-c++src',
    framework: 'C++17',
    tagline: 'DSA & High Performance',
    accentColor: '#00599C',
    badgeBg: '#EFF6FF',
    logo: require('../../assets/codegen-logos/cpp.png'),
    previewMode: 'console',
    starterFileName: 'main.cpp',
    starterCode: `#include <iostream>
using namespace std;

int main() {
    cout << "Hello, CrackWithAI C++!" << endl;
    return 0;
}`,
    starterOutput: 'Hello, CrackWithAI C++!',
    starterExplanation: 'Fast standard C++17 console program using <iostream>.',
  },
  {
    id: 'go',
    name: 'Go',
    ext: 'go',
    mimeType: 'text/x-go',
    framework: 'Go',
    tagline: 'Cloud & Concurrent APIs',
    accentColor: '#0891B2',
    badgeBg: '#ECFEFF',
    logo: require('../../assets/codegen-logos/go.png'),
    previewMode: 'console',
    starterFileName: 'main.go',
    starterCode: `package main

import "fmt"

func main() {
    fmt.Println("Hello, CrackWithAI Go!")
}`,
    starterOutput: 'Hello, CrackWithAI Go!',
    starterExplanation: 'Minimal idiomatic Go main package printing formatted greeting output.',
  },
  {
    id: 'sql',
    name: 'SQL',
    ext: 'sql',
    mimeType: 'application/sql',
    framework: 'PostgreSQL / SQL',
    tagline: 'Queries, Joins & Analytics',
    accentColor: '#4F46E5',
    badgeBg: '#EEF2FF',
    logo: require('../../assets/codegen-logos/sql.png'),
    previewMode: 'console',
    starterFileName: 'query.sql',
    starterCode: `SELECT id, full_name, is_verified
FROM users
WHERE is_verified = true
ORDER BY created_at DESC
LIMIT 10;`,
    starterOutput: 'Returned up to 10 verified users sorted newest first.',
    starterExplanation: 'Parameterized SQL query filtering verified accounts with sorted pagination.',
  },
];

export const getCodeLanguageSpec = (languageName?: string): CodeLanguageSpec => {
  const normalized = String(languageName || '').trim().toLowerCase();
  return (
    CODE_LANGUAGES.find(
      (item) =>
        item.name.toLowerCase() === normalized ||
        item.id === normalized ||
        (normalized.includes('react') && !normalized.includes('native') && item.id === 'react-native')
    ) || CODE_LANGUAGES[0]
  );
};

export type CodeTokenKind =
  | 'comment'
  | 'string'
  | 'keyword'
  | 'function'
  | 'number'
  | 'tag'
  | 'plain';

export interface CodeToken {
  text: string;
  kind: CodeTokenKind;
}

const KEYWORD_SET = new Set([
  'def', 'if', 'elif', 'else', 'for', 'while', 'return', 'import', 'from', 'as', 'pass', 'raise', 'with', 'try', 'except', 'finally', 'in', 'not', 'and', 'or', 'lambda', 'class',
  'const', 'let', 'var', 'function', 'export', 'default', 'async', 'await', 'new', 'throw', 'catch', 'switch', 'case', 'break', 'continue', 'typeof', 'interface', 'type', 'extends', 'implements',
  'public', 'private', 'protected', 'static', 'void', 'int', 'float', 'double', 'boolean', 'bool', 'char', 'package', 'func', 'using', 'namespace', 'include',
  'SELECT', 'FROM', 'WHERE', 'ORDER', 'BY', 'LIMIT', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE', 'JOIN', 'ON', 'AS', 'GROUP', 'DESC', 'ASC',
  'select', 'from', 'where', 'order', 'by', 'limit', 'insert', 'into', 'values', 'update', 'set', 'delete', 'join', 'on', 'group', 'desc', 'asc',
]);

const LITERAL_SET = new Set([
  'True', 'False', 'None', 'true', 'false', 'null', 'undefined', 'NaN', '__main__', '__name__',
]);

const TOKEN_PATTERN = /(\/\/.*$|#.*$|--\s.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|<\/?[a-zA-Z0-9-]+>?|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b(?=\s*\()|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;

export function tokenizeCodeLine(line: string): CodeToken[] {
  if (!line) {
    return [{ text: ' ', kind: 'plain' }];
  }

  const tokens: CodeToken[] = [];
  let cursor = 0;

  line.replace(TOKEN_PATTERN, (match, _group, offset: number) => {
    if (offset > cursor) {
      tokens.push({ text: line.slice(cursor, offset), kind: 'plain' });
    }

    let kind: CodeTokenKind = 'plain';
    if (match.startsWith('//') || match.startsWith('#') || match.startsWith('-- ')) {
      kind = 'comment';
    } else if (
      (match.startsWith('"') && match.endsWith('"')) ||
      (match.startsWith("'") && match.endsWith("'")) ||
      (match.startsWith('`') && match.endsWith('`'))
    ) {
      kind = 'string';
    } else if (match.startsWith('<')) {
      kind = 'tag';
    } else if (/^\d/.test(match) || LITERAL_SET.has(match)) {
      kind = 'number';
    } else if (KEYWORD_SET.has(match)) {
      kind = 'keyword';
    } else if (line[offset + match.length] === '(') {
      kind = 'function';
    }

    tokens.push({ text: match, kind });
    cursor = offset + match.length;
    return match;
  });

  if (cursor < line.length) {
    tokens.push({ text: line.slice(cursor), kind: 'plain' });
  }

  return tokens.length ? tokens : [{ text: line, kind: 'plain' }];
}

export const CODE_TOKEN_COLORS: Record<CodeTokenKind, string> = {
  comment: '#64748B',
  string: '#FDBA74',
  keyword: '#93C5FD',
  function: '#FDE047',
  number: '#6EE7B7',
  tag: '#F472B6',
  plain: '#E2E8F0',
};

export function stripMarkdownCodeFences(raw: string): string {
  const trimmed = String(raw || '').trim();
  const match = trimmed.match(/^```[a-zA-Z0-9_+#.-]*\s*\n([\s\S]*?)\n?```$/);
  return match ? match[1].trim() : trimmed;
}

export function buildLanguageFallbackResult(prompt: string, languageName?: string) {
  const spec = getCodeLanguageSpec(languageName);
  const cleanPrompt = String(prompt || '').trim();
  const lower = cleanPrompt.toLowerCase();
  const slug =
    cleanPrompt
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 24) || 'solution';
  const fileName = `${slug}.${spec.ext}`;
  const isCalc = lower.includes('calc') || lower.includes('math') || lower.includes('add');
  const isLogin = lower.includes('login') || lower.includes('auth') || lower.includes('form');

  if (spec.id === 'python') {
    if (isCalc) {
      return {
        fileName,
        code: `def calculate(a: float, op: str, b: float) -> float:
    if op == "+":
        return a + b
    if op == "-":
        return a - b
    if op == "*":
        return a * b
    if op == "/":
        if b == 0:
            raise ValueError("Cannot divide by zero")
        return a / b
    raise ValueError(f"Unsupported operator: {op}")

if __name__ == "__main__":
    print("12 + 8 =", calculate(12, "+", 8))
    print("45 / 5 =", calculate(45, "/", 5))`,
        output: '12 + 8 = 20\n45 / 5 = 9.0',
        explanation: 'Clean Python 3 calculator function with operator validation and zero-division protection.',
      };
    }
    return {
      fileName,
      code: `def solve_task(description: str) -> dict:
    """CrackWithAI Python 3 solution."""
    return {
        "status": "success",
        "task": description,
    }

if __name__ == "__main__":
    result = solve_task(${JSON.stringify(cleanPrompt || 'Hello World')})
    print("Output:", result)`,
      output: `Output: {'status': 'success', 'task': '${cleanPrompt || 'Hello World'}'}`,
      explanation: `Generated typed Python 3 function tailored for "${cleanPrompt || 'your task'}".`,
    };
  }

  if (spec.id === 'html-css') {
    const html = isLogin
      ? `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; font-family: system-ui; background: #f5f3ff; }
    .box { width: 300px; background: #fff; padding: 24px; border-radius: 16px; box-shadow: 0 12px 32px rgba(109,40,217,0.14); display: grid; gap: 12px; }
    input { padding: 11px 12px; border: 1px solid #cbd5e1; border-radius: 10px; }
    button { padding: 12px; border: 0; border-radius: 10px; background: #6d28d9; color: #fff; font-weight: 700; }
    #msg { color: #059669; font-size: 13px; font-weight: 600; }
  </style>
</head>
<body>
  <form class="box" onsubmit="event.preventDefault(); document.getElementById('msg').textContent='Login submitted for ' + email.value;">
    <h2 style="margin:0;color:#1e1b4b;">Sign In</h2>
    <input id="email" type="email" placeholder="you@example.com" required />
    <input type="password" placeholder="Password" required />
    <button type="submit">Login</button>
    <div id="msg"></div>
  </form>
</body>
</html>`
      : spec.starterCode;

    return {
      fileName,
      code: html,
      output: 'Live HTML5 + CSS3 card rendered in preview.',
      explanation: 'Interactive responsive web page ready to preview and download.',
    };
  }

  if (isCalc && (spec.id === 'javascript' || spec.id === 'typescript' || spec.id === 'nodejs')) {
    const isTs = spec.id === 'typescript';
    return {
      fileName,
      code: `function calculate(a${isTs ? ': number' : ''}, op${isTs ? ': string' : ''}, b${isTs ? ': number' : ''})${isTs ? ': number' : ''} {
  switch (op) {
    case '+': return a + b;
    case '-': return a - b;
    case '*': return a * b;
    case '/': return b === 0 ? NaN : a / b;
    default: throw new Error('Invalid operator: ' + op);
  }
}

console.log('12 + 8 =', calculate(12, '+', 8));
console.log('45 / 5 =', calculate(45, '/', 5));`,
      output: '12 + 8 = 20\n45 / 5 = 9',
      explanation: `Modular ${spec.name} arithmetic calculator with switch dispatch and safe zero handling.`,
    };
  }

  return {
    fileName: spec.starterFileName,
    code: spec.starterCode,
    output: spec.starterOutput,
    explanation: spec.starterExplanation,
  };
}
