#include "../../01_主线/形式化验证/code/covering.hpp"
#include "../../01_主线/形式化验证/code/recursive_script.hpp"

#include <iostream>
#include <sstream>
#include <string>

namespace {

class JsonWriter {
  unsigned long long next_id_ = 1;

  static void string(std::ostream& out, const std::string& value) {
    out << '"';
    for (unsigned char character : value) {
      switch (character) {
        case '"': out << "\\\""; break;
        case '\\': out << "\\\\"; break;
        case '\b': out << "\\b"; break;
        case '\f': out << "\\f"; break;
        case '\n': out << "\\n"; break;
        case '\r': out << "\\r"; break;
        case '\t': out << "\\t"; break;
        default:
          if (character < 0x20) {
            static constexpr char hex[] = "0123456789abcdef";
            out << "\\u00" << hex[character >> 4] << hex[character & 15];
          } else {
            out << static_cast<char>(character);
          }
      }
    }
    out << '"';
  }

  std::string id() {
    return "node-" + std::to_string(next_id_++);
  }

  static bool is_zero(const Node& node) {
    return std::holds_alternative<I0>(node);
  }

  static bool contains_recursion(const Node& node) {
    if (auto tree = std::get_if<Tp>(&node)) return contains_recursion(**tree);
    if (auto forest = std::get_if<Fp>(&node)) {
      for (const auto& [arity, tree] : (**forest).son) {
        (void)arity;
        if (contains_recursion(*tree)) return true;
      }
    }
    return false;
  }

  static bool contains_recursion(const Tree& tree) {
    if (tree.is_rec) return true;
    for (const Node& child : tree.son) {
      if (contains_recursion(child)) return true;
    }
    return false;
  }

  static long long recursive_path_child(const Tree& tree) {
    if (tree.is_rec) return -1;
    long long candidate = -1;
    for (i8 branch = 0; branch < tree.n; ++branch) {
      if (contains_recursion(tree[branch])) {
        if (candidate != -1) return -1;
        candidate = static_cast<long long>(branch);
      } else if (!is_zero(tree[branch])) {
        return -1;
      }
    }
    return candidate;
  }

  void node(std::ostream& out, const Node& value) {
    if (std::holds_alternative<I0>(value)) {
      out << "{\"id\":";
      string(out, id());
      out << ",\"type\":\"leaf\",\"value\":0}";
      return;
    }
    if (std::holds_alternative<I1>(value)) {
      out << "{\"id\":";
      string(out, id());
      out << ",\"type\":\"leaf\",\"value\":1}";
      return;
    }
    if (auto tree = std::get_if<Tp>(&value)) {
      this->tree(out, **tree);
      return;
    }
    forest(out, **std::get_if<Fp>(&value));
  }

  void recursion(std::ostream& out) {
    out << "{\"id\":";
    string(out, id());
    out << ",\"type\":\"recursion\"}";
  }

  void tree(std::ostream& out, const Tree& value) {
    out << "{\"id\":";
    string(out, id());
    out << ",\"type\":\"tree\",\"arity\":" << value.n
        << ",\"recursive\":" << (value.is_rec ? "true" : "false");
    out << ",\"axis\":";
    string(out, value.axis);
    const long long path_child = recursive_path_child(value);
    if (path_child >= 0) out << ",\"recursivePathChild\":" << path_child;
    out << ",\"children\":[";
    for (i8 branch = 0; branch < value.n; ++branch) {
      if (branch) out << ',';
      if (value.is_rec && branch == value.pos) recursion(out);
      else node(out, value[branch]);
    }
    out << "]}";
  }

  void forest(std::ostream& out, const Forest& value) {
    if (value.son.size() == 1) {
      tree(out, *value.son.begin()->second);
      return;
    }
    out << "{\"id\":";
    string(out, id());
    out << ",\"type\":\"sum\",\"terms\":[";
    bool first = true;
    for (const auto& [arity, term] : value.son) {
      (void)arity;
      if (!first) out << ',';
      first = false;
      tree(out, *term);
    }
    out << "]}";
  }

public:
  static void quote(std::ostream& out, const std::string& value) {
    string(out, value);
  }

  void expression(std::ostream& out, const Node& value) {
    node(out, value);
  }

  void expression(std::ostream& out, const Forest& value) {
    forest(out, value);
  }

  void expression(std::ostream& out, const Tree& value) {
    tree(out, value);
  }

  void document(std::ostream& out, const Forest& value, const std::string& normalized) {
    out << "{\"ok\":true,\"normalized\":";
    string(out, normalized);
    out << ",\"ast\":";
    forest(out, value);
    out << '}';
  }

  static void error(std::ostream& out, const std::string& message) {
    out << "{\"ok\":false,\"error\":";
    string(out, message);
    out << '}';
  }
};

struct TraceStep {
  std::size_t index = 0;
  Node before = I0{};
  Node term = I0{};
  Node after = I0{};
  std::string before_text;
  std::string term_text;
  std::string expanded_text;
  std::string after_text;
};

struct Trace {
  bool ok = true;
  bool additive = true;
  std::string error;
  std::vector<TraceStep> steps;
  Node result = I0{};
  std::string result_text;
};

Node forest_node(const Forest& forest) {
  return copy(forest);
}

Node parse_node(const std::string& source) {
  std::size_t begin = 0;
  while (begin < source.size() && std::isspace(static_cast<unsigned char>(source[begin]))) ++begin;
  std::size_t end = source.size();
  while (end > begin && std::isspace(static_cast<unsigned char>(source[end - 1]))) --end;
  const std::string trimmed = source.substr(begin, end - begin);
  if (trimmed == "0") return I0{};
  if (trimmed == "1") return I1{};
  recursive_script::Script script;
  auto forest = recursive_script::parse(trimmed, &script);
  return forest_node(*forest);
}

Trace trace_forest(const Forest& forest, bool additive, bool finite_exit) {
  Trace trace;
  trace.additive = additive;
  Node accumulated = additive ? Node{I0{}} : Node{I1{}};
  try {
    for (const auto& [arity, tree] : forest.son) {
      (void)arity;
      TraceStep step;
      step.index = trace.steps.size() + 1;
      step.before = copy(accumulated);
      step.term = copy(*tree);
      step.before_text = show(step.before);
      step.term_text = show(step.term);
      Node next = additive
        ? plus(accumulated, step.term, finite_exit, &step.expanded_text)
        : sub(accumulated, step.term, finite_exit, &step.expanded_text);
      step.after_text = show(next);
      step.after = copy(next);
      accumulated = std::move(next);
      trace.steps.push_back(std::move(step));
    }
    trace.result = copy(accumulated);
    trace.result_text = show(accumulated);
  } catch (const std::exception& error) {
    trace.ok = false;
    trace.error = error.what();
    trace.result = copy(accumulated);
    trace.result_text = show(accumulated);
  }
  return trace;
}

void write_trace(std::ostream& output, JsonWriter& writer, const Trace& trace) {
  output << "{\"ok\":" << (trace.ok ? "true" : "false")
         << ",\"strategy\":\"" << (trace.additive ? "plus" : "sub") << "\"";
  if (!trace.error.empty()) {
    output << ",\"error\":";
    JsonWriter::quote(output, trace.error);
  }
  output << ",\"initialText\":\"" << (trace.additive ? "0" : "1") << "\""
         << ",\"steps\":[";
  bool first = true;
  for (const TraceStep& step : trace.steps) {
    if (!first) output << ',';
    first = false;
    output << "{\"index\":" << step.index << ",\"kind\":";
    JsonWriter::quote(output, trace.additive ? "add" : "subtract");
    output << ",\"beforeText\":";
    JsonWriter::quote(output, step.before_text);
    output << ",\"termText\":";
    JsonWriter::quote(output, step.term_text);
    output << ",\"expandedText\":";
    JsonWriter::quote(output, step.expanded_text);
    output << ",\"afterText\":";
    JsonWriter::quote(output, step.after_text);
    output << ",\"before\":";
    writer.expression(output, step.before);
    output << ",\"term\":";
    writer.expression(output, step.term);
    if (!step.expanded_text.empty() && step.expanded_text != step.after_text) {
      Parser parser(step.expanded_text);
      auto expanded = parser.parse();
      output << ",\"expanded\":";
      writer.expression(output, *expanded);
    }
    output << ",\"after\":";
    writer.expression(output, step.after);
    output << '}';
  }
  output << "],\"resultText\":";
  JsonWriter::quote(output, trace.result_text);
  output << ",\"result\":";
  writer.expression(output, trace.result);
  output << ",\"finished\":"
         << ((trace.additive ? std::holds_alternative<I1>(trace.result)
                             : std::holds_alternative<I0>(trace.result)) ? "true" : "false")
         << '}';
}

void write_string_list(std::ostream& output, const std::set<std::string>& values) {
  output << '[';
  bool first = true;
  for (const std::string& value : values) {
    if (!first) output << ',';
    first = false;
    JsonWriter::quote(output, value);
  }
  output << ']';
}

void write_depth_vector(std::ostream& output, const DV& values) {
  output << '[';
  bool first = true;
  for (const auto& [axis, depth] : values) {
    if (!first) output << ',';
    first = false;
    output << "{\"axis\":";
    JsonWriter::quote(output, axis);
    output << ",\"depth\":" << depth << '}';
  }
  output << ']';
}

void write_loop_vector(std::ostream& output, const std::map<Axis, int>& values) {
  output << '[';
  bool first = true;
  for (const auto& [axis, count] : values) {
    if (!first) output << ',';
    first = false;
    output << "{\"axis\":";
    JsonWriter::quote(output, axis);
    output << ",\"count\":" << count << '}';
  }
  output << ']';
}

void write_audit(std::ostream& output, const Audit& audit_result) {
  output << "{\"legal\":" << (audit_result.legal() ? "true" : "false")
         << ",\"verdict\":";
  JsonWriter::quote(output, audit_result.legal()
    ? "LEGAL_RECURSIVE_SKELETON" : "REJECTED_OR_NOT_YET_SUPPORTED");
  output << ",\"shape\":{\"zSimple\":" << (audit_result.shape.z_simple ? "true" : "false")
         << ",\"onlyRecursive\":" << (audit_result.shape.only_rec ? "true" : "false")
         << ",\"trees\":" << audit_result.shape.trees << ",\"why\":";
  JsonWriter::quote(output, audit_result.shape.why);
  output << "},\"cones\":[";
  for (std::size_t index = 0; index < audit_result.cones.size(); ++index) {
    if (index) output << ',';
    const Cone& cone = audit_result.cones[index];
    output << "{\"index\":" << index + 1 << ",\"text\":";
    JsonWriter::quote(output, show(cone));
    output << ",\"from\":";
    JsonWriter::quote(output, cone.from);
    output << ",\"base\":";
    write_depth_vector(output, cone.base);
    output << ",\"loops\":";
    write_loop_vector(output, cone.loop);
    output << '}';
  }
  output << "],\"distinct\":{\"ok\":" << (audit_result.distinct ? "true" : "false");
  if (!audit_result.distinct) {
    output << ",\"left\":" << audit_result.bad_a + 1
           << ",\"right\":" << audit_result.bad_b + 1
           << ",\"collisionText\":";
    JsonWriter::quote(output, show(audit_result.collision));
    output << ",\"collision\":";
    write_depth_vector(output, audit_result.collision);
  }
  output << "},\"finiteExit\":{\"checked\":" << (audit_result.dense.checked ? "true" : "false")
         << ",\"ok\":" << (audit_result.dense.ok ? "true" : "false")
         << ",\"covered\":" << audit_result.dense.covered
         << ",\"total\":" << audit_result.dense.total
         << ",\"why\":";
  JsonWriter::quote(output, audit_result.dense.why);
  output << ",\"holeText\":";
  JsonWriter::quote(output, showExit(audit_result.dense.hole));
  output << "}}";
}

Node unfold_once(const Node& value);

Tp unfold_tree_once(const Tree& value) {
  auto answer = std::make_unique<Tree>(value.n, false, -1ull, value.axis);
  for (i8 branch = 0; branch < value.n; ++branch) {
    if (value.is_rec && branch == value.pos) (*answer)[branch] = copy(value);
    else (*answer)[branch] = unfold_once(value[branch]);
  }
  return answer;
}

Node unfold_once(const Node& value) {
  if (value.index() <= 1) return copy(value);
  if (auto tree = std::get_if<Tp>(&value)) return unfold_tree_once(**tree);
  auto answer = std::make_unique<Forest>();
  for (const auto& [arity, tree] : (**std::get_if<Fp>(&value)).son)
    answer->son.emplace(arity, unfold_tree_once(*tree));
  return answer;
}

}  // namespace

std::string parse_covering_document(const std::string& source) {
  std::ostringstream output;
  try {
    Parser parser(source);
    auto forest = parser.parse();
    std::ostringstream normalized;
    normalized << *forest;
    JsonWriter writer;
    writer.document(output, *forest, normalized.str());
  } catch (const std::exception& error) {
    JsonWriter::error(output, error.what());
  }
  return output.str();
}

std::string prove_covering_document(const std::string& source) {
  std::ostringstream output;
  try {
    Parser parser(source);
    auto forest = parser.parse();
    JsonWriter writer;
    std::ostringstream normalized;
    normalized << *forest;

    output << "{\"ok\":true,\"input\":";
    JsonWriter::quote(output, normalized.str());
    output << ",\"inputAst\":";
    writer.expression(output, *forest);
    output << ",\"steps\":[";

    Node accumulated = I0{};
    bool first = true;
    std::size_t index = 0;
    for (const auto& [arity, tree] : forest->son) {
      (void)arity;
      Node before = copy(accumulated);
      Node term = copy(*tree);
      std::string expanded;
      Node after = plus(accumulated, term, false, &expanded);
      Fp expanded_forest;
      if (!expanded.empty()) {
        Parser expanded_parser(expanded);
        expanded_forest = expanded_parser.parse();
      }

      if (!first) output << ',';
      first = false;
      output << "{\"index\":" << ++index << ",\"kind\":\"add\",\"beforeText\":";
      JsonWriter::quote(output, show(before));
      output << ",\"termText\":";
      JsonWriter::quote(output, show(term));
      output << ",\"expandedText\":";
      JsonWriter::quote(output, expanded);
      output << ",\"afterText\":";
      JsonWriter::quote(output, show(after));
      output << ",\"before\":";
      writer.expression(output, before);
      output << ",\"term\":";
      writer.expression(output, term);
      if (expanded_forest) {
        output << ",\"expanded\":";
        writer.expression(output, *expanded_forest);
      }
      output << ",\"after\":";
      writer.expression(output, after);
      output << '}';
      accumulated = std::move(after);
    }

    output << "],\"resultText\":";
    JsonWriter::quote(output, show(accumulated));
    output << ",\"result\":";
    writer.expression(output, accumulated);
    output << ",\"covered\":" << (std::holds_alternative<I1>(accumulated) ? "true" : "false") << '}';
  } catch (const std::exception& error) {
    JsonWriter::error(output, error.what());
  }
  return output.str();
}

std::string analyze_covering_document(const std::string& source, bool finite_exit) {
  std::ostringstream output;
  try {
    recursive_script::Script script;
    auto forest = recursive_script::parse(source, &script);
    JsonWriter writer;
    const Trace plus_trace = trace_forest(*forest, true, finite_exit);
    const Trace sub_trace = trace_forest(*forest, false, finite_exit);
    const Audit audit_result = audit(*forest);
    std::ostringstream normalized;
    normalized << *forest;

    output << "{\"ok\":true,\"input\":";
    JsonWriter::quote(output, normalized.str());
    output << ",\"inputAst\":";
    writer.expression(output, *forest);
    output << ",\"script\":{\"complete\":" << (script.complete() ? "true" : "false")
           << ",\"assumptions\":";
    write_string_list(output, script.assumption);
    output << "},\"finiteExit\":" << (finite_exit ? "true" : "false")
           << ",\"terms\":[";
    bool first = true;
    std::size_t index = 0;
    for (const auto& [arity, tree] : forest->son) {
      (void)arity;
      if (!first) output << ',';
      first = false;
      output << "{\"index\":" << ++index << ",\"text\":";
      JsonWriter::quote(output, show(*tree));
      output << ",\"ast\":";
      writer.expression(output, *tree);
      output << '}';
    }
    output << "],\"plus\":";
    write_trace(output, writer, plus_trace);
    output << ",\"sub\":";
    write_trace(output, writer, sub_trace);
    output << ",\"audit\":";
    write_audit(output, audit_result);
    const bool covered = plus_trace.ok && std::holds_alternative<I1>(plus_trace.result);
    const bool empty = sub_trace.ok && std::holds_alternative<I0>(sub_trace.result);
    output << ",\"verified\":" << (covered && script.complete() ? "true" : "false")
           << ",\"dualVerified\":" << (covered && empty && script.complete() ? "true" : "false") << '}';
  } catch (const std::exception& error) {
    JsonWriter::error(output, error.what());
  }
  return output.str();
}

std::string rewrite_covering_document(const std::string& operation,
                                      const std::string& left_source,
                                      const std::string& right_source,
                                      bool finite_exit) {
  std::ostringstream output;
  try {
    JsonWriter writer;
    Node before = parse_node(left_source);
    Node operand = I0{};
    Node after = I0{};
    std::string expanded;
    if (operation == "plus" || operation == "sub") {
      operand = parse_node(right_source);
      after = operation == "plus"
        ? plus(before, operand, finite_exit, &expanded)
        : sub(before, operand, finite_exit, &expanded);
    } else if (operation == "complement") {
      Node one = I1{};
      after = sub(one, before, finite_exit, &expanded);
    } else if (operation == "simplify") {
      after = simplify(copy(before), finite_exit);
    } else if (operation == "unfold") {
      after = unfold_once(before);
      expanded = show(after);
    } else {
      throw std::runtime_error("[rewrite] 未知操作: " + operation);
    }

    output << "{\"ok\":true,\"operation\":";
    JsonWriter::quote(output, operation);
    output << ",\"finiteExit\":" << (finite_exit ? "true" : "false")
           << ",\"beforeText\":";
    JsonWriter::quote(output, show(before));
    output << ",\"operandText\":";
    JsonWriter::quote(output, show(operand));
    output << ",\"expandedText\":";
    JsonWriter::quote(output, expanded);
    output << ",\"afterText\":";
    JsonWriter::quote(output, show(after));
    output << ",\"before\":";
    writer.expression(output, before);
    output << ",\"operand\":";
    writer.expression(output, operand);
    output << ",\"after\":";
    writer.expression(output, after);
    output << '}';
  } catch (const std::exception& error) {
    JsonWriter::error(output, error.what());
  }
  return output.str();
}

#ifndef COVERING_PARSER_LIBRARY
int main(int argc, char** argv) {
  std::ios::sync_with_stdio(false);
  std::ostringstream input;
  input << std::cin.rdbuf();
  const std::string mode = argc > 1 ? argv[1] : "parse";
  if (mode == "analyze") std::cout << analyze_covering_document(input.str(), argc > 2 && std::string(argv[2]) == "finite");
  else if (mode == "rewrite" && argc > 3) {
    std::cout << rewrite_covering_document(argv[2], input.str(), argv[3], argc > 4 && std::string(argv[4]) == "finite");
  } else std::cout << parse_covering_document(input.str());
}
#endif
