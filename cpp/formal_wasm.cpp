#include <bits/stdc++.h>

// GitHub Pages cannot provide the cross-origin isolation required by shared-memory
// WebAssembly threads.  The browser build therefore maps the verifier's small
// worker pools to a deterministic in-line executor.  The formal algorithms and
// their inputs remain the original C++ sources; only scheduling changes.
namespace std {
struct covering_sync_yield {};

class covering_sync_thread {
  struct State {
    std::function<void()> function;
    bool joined = false;
  };
  std::shared_ptr<State> state_;

  static std::vector<std::weak_ptr<State>>& registry() {
    static std::vector<std::weak_ptr<State>> value;
    return value;
  }

public:
  using native_handle_type = void*;
  class id {
  public:
    friend bool operator==(id, id) = default;
  };

  covering_sync_thread() noexcept = default;
  covering_sync_thread(const covering_sync_thread&) = delete;
  covering_sync_thread& operator=(const covering_sync_thread&) = delete;
  covering_sync_thread(covering_sync_thread&&) noexcept = default;
  covering_sync_thread& operator=(covering_sync_thread&&) noexcept = default;

  template<class Function, class... Args>
  explicit covering_sync_thread(Function&& function, Args&&... args) {
    state_ = std::make_shared<State>();
    auto callable = std::forward<Function>(function);
    auto arguments = std::make_tuple(std::forward<Args>(args)...);
    state_->function = [callable = std::move(callable), arguments = std::move(arguments)]() mutable {
      std::apply(callable, arguments);
    };
    registry().push_back(state_);
  }

  bool joinable() const noexcept { return state_ && !state_->joined; }
  void join() {
    if (!joinable()) return;
    state_->joined = true;
    state_->function();
  }
  void detach() noexcept { if (state_) state_->joined = true; }
  id get_id() const noexcept { return {}; }
  native_handle_type native_handle() noexcept { return nullptr; }
  static unsigned hardware_concurrency() noexcept { return 1; }

  static void pump() {
    auto& all = registry();
    all.erase(std::remove_if(all.begin(), all.end(), [](const auto& weak) { return weak.expired(); }), all.end());
    for (const auto& weak : all) {
      auto state = weak.lock();
      if (!state || state->joined) continue;
      try { state->function(); }
      catch (const covering_sync_yield&) {}
    }
  }
};

class covering_sync_condition_variable {
  static bool& pumping() {
    static thread_local bool value = false;
    return value;
  }

public:
  void notify_one() noexcept {}
  void notify_all() noexcept {}

  template<class Lock, class Predicate>
  void wait(Lock&, Predicate predicate) {
    if (predicate()) return;
    if (pumping()) throw covering_sync_yield{};
    pumping() = true;
    covering_sync_thread::pump();
    pumping() = false;
    if (!predicate()) throw std::runtime_error("浏览器单线程任务队列未能完成");
  }
};
}  // namespace std

#define thread covering_sync_thread
#define condition_variable covering_sync_condition_variable
#define main covering_console_main
#include "../../01_主线/形式化验证/code/covering.cpp"
#undef main
#undef condition_variable
#undef thread

#include <emscripten/bind.h>

namespace {

class StreamCapture {
  std::ostringstream output_;
  std::streambuf* old_out_ = nullptr;
  std::streambuf* old_error_ = nullptr;

public:
  StreamCapture() {
    old_out_ = std::cout.rdbuf(output_.rdbuf());
    old_error_ = std::cerr.rdbuf(output_.rdbuf());
  }
  ~StreamCapture() {
    std::cout.rdbuf(old_out_);
    std::cerr.rdbuf(old_error_);
  }
  std::string str() const { return output_.str(); }
};

void quote(std::ostream& output, const std::string& value) {
  output << '"';
  for (unsigned char character : value) {
    switch (character) {
      case '"': output << "\\\""; break;
      case '\\': output << "\\\\"; break;
      case '\b': output << "\\b"; break;
      case '\f': output << "\\f"; break;
      case '\n': output << "\\n"; break;
      case '\r': output << "\\r"; break;
      case '\t': output << "\\t"; break;
      default:
        if (character < 0x20) {
          static constexpr char hex[] = "0123456789abcdef";
          output << "\\u00" << hex[character >> 4] << hex[character & 15];
        } else output << static_cast<char>(character);
    }
  }
  output << '"';
}

std::string result_json(bool ok, int code, const std::string& output,
                        const std::string& artifact = {}, const std::string& error = {}) {
  std::ostringstream json;
  json << "{\"ok\":" << (ok ? "true" : "false") << ",\"code\":" << code << ",\"output\":";
  quote(json, output);
  if (!artifact.empty()) {
    json << ",\"artifact\":";
    quote(json, artifact);
  }
  if (!error.empty()) {
    json << ",\"error\":";
    quote(json, error);
  }
  json << '}';
  return json.str();
}

}  // namespace

std::string run_formal_command(const std::string& command,
                               const std::string& input,
                               unsigned id,
                               const std::string& block,
                               std::size_t first,
                               std::size_t second,
                               std::size_t third) {
  StreamCapture capture;
  int code = 0;
  std::string artifact;
  try {
    executable_dir = "/app/examples";
    if (command == "verify-expression") code = verifyExpression(input);
    else if (command == "proof-expression") code = proveExpression(input);
    else if (command == "ring") code = verifyExpression(input);
    else if (command == "free") code = verifyFree(input);
    else if (command == "box") code = verifyFiniteBox(input, false);
    else if (command == "suggest-box") code = verifyFiniteBox(input, true);
    else if (command == "construction") {
      auto result = verifyConstruction(id);
      code = result.structural() ? (result.exact_x ? 0 : 3) : 2;
    } else if (command == "support") code = verifyConstruction(id, true).support ? 0 : 2;
    else if (command == "support-reference") code = verifyConstructionReference(id, true).support ? 0 : 2;
    else if (command == "exact") code = verifyExact(id);
    else if (command == "exact-sub") code = verifyExactSub(id);
    else if (command == "cover-exact") code = verifyExactCoverage(id, first ? first : 2000000);
    else if (command == "placement-mass") code = reportPlacementMass(id, first ? first : 2000000);
    else if (command == "obligations-exact") code = verifyExactObligations(id, first ? first : 2000000);
    else if (command == "contexts") code = contextStats(id);
    else if (command == "stats") code = constructionStats(id);
    else if (command == "packed") code = packedStats(id);
    else if (command == "macro") code = verifyMacro(id);
    else if (command == "upgrade44") code = auditUpgrade44();
    else if (command == "diagnose-x") code = diagnoseNakedBlock(id, block);
    else if (command == "solve-x") code = diagnoseNakedBlock(id, block, 2000000, true, first ? first : 20000000);
    else if (command == "place") code = searchPlacement(id, block, first ? first : 100000);
    else if (command == "place-point") code = searchPointPlacement(id, block, first ? first : 2048, second ? second : 3);
    else if (command == "assign") code = suggestConstruction(id, first ? first : 64);
    else if (command == "construct-context") code = constructContextRepresentatives(
      id, first ? first : 512, second ? second : 3, third ? third : 512);
    else if (command == "construct-reps") code = constructRepresentatives(
      id, first ? first : 512, second ? second : 3, third ? third : 2048);
    else if (command == "solve-reps") code = solveRepresentatives(
      id, first ? first : 1024, second ? second : 8192, third ? third : 2000000);
    else if (command == "lean") {
      const fs::path output = "/tmp/Cover" + std::to_string(id) + ".lean";
      code = exportLean(id, output);
      artifact = readFile(output);
    } else if (command == "self-test") code = selfTest();
    else throw std::runtime_error("未知浏览器形式化命令: " + command);
    return result_json(true, code, capture.str(), artifact);
  } catch (const std::exception& error) {
    return result_json(false, 1, capture.str(), artifact, error.what());
  }
}

EMSCRIPTEN_BINDINGS(covering_formal) {
  emscripten::function("runFormalCommand", &run_formal_command);
}
