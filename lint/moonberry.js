import { definePlugin, defineRule } from "vite-plus/lint/plugins";

const noComments = defineRule({
  meta: { messages: { forbidden: "Remove this comment from app source." } },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          context.report({ loc: comment.loc, messageId: "forbidden" });
        }
      },
    };
  },
});

export default definePlugin({
  meta: { name: "moonberry" },
  rules: { "no-comments": noComments },
});
