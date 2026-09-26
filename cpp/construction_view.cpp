// Read-only display bridge: export the existing construction frontend's shared
// DAG. Do not run coverage checks or copy the DAG into an exponential tree.
#include "../../01_主线/形式化验证/code/construction_frontend.hpp"
#include <iostream>

namespace construction_view {
void quote(std::ostream& out,const std::string& value) {
  out << '"';
  for(unsigned char c:value) {
    if(c=='"'||c=='\\') out << '\\' << c;
    else if(c=='\n') out << "\\n";
    else if(c=='\r') out << "\\r";
    else if(c=='\t') out << "\\t";
    else if(c<32) out << ' ';
    else out << c;
  }
  out << '"';
}
std::string parse(const std::string& source) {
  using namespace construction_frontend;
  try {
    if(source.size()>4*1024*1024) throw std::runtime_error("构造文件超过 4 MiB");
    auto script=recursive_script::read(source,false);
    Document document(source);
    auto root=document.parse();
    std::vector<Ptr> nodes;
    std::unordered_map<const Term*,size_t> ids;
    std::function<size_t(const Ptr&)> visit=[&](const Ptr& node) {
      if(auto it=ids.find(node.get());it!=ids.end()) return it->second;
      if(nodes.size()>=100000) throw std::runtime_error("共享结构超过 100000 个节点");
      size_t id=nodes.size();ids[node.get()]=id;nodes.push_back(node);
      for(const auto& child:node->child) visit(child);
      return id;
    };
    visit(root);
    std::map<std::string,size_t> names;
    for(const auto& [name,text]:script.definition) names[name]=visit(document.named(name));
    const char* kinds[]={"empty","covered","unit","atom","split","arrow","sum","product"};
    std::ostringstream out;
    out << "{\"ok\":true,\"root\":0,\"nodes\":[";
    for(size_t i=0;i<nodes.size();++i) {
      if(i) out << ',';
      const auto& n=nodes[i];
      out << "{\"kind\":\"" << kinds[static_cast<int>(n->kind)]
          << "\",\"prime\":" << n->prime << ",\"power\":" << n->power
          << ",\"value\":" << n->value << ",\"fixed\":" << (n->fixed_placement?"true":"false")
          << ",\"exactCopy\":" << (n->exact_copy?"true":"false")
          << ",\"boundReference\":" << (n->bound_reference?"true":"false")
          << ",\"reference\":";
      quote(out,n->reference);
      out << ",\"children\":[";
      for(size_t j=0;j<n->child.size();++j) {if(j) out << ',';out << ids.at(n->child[j].get());}
      out << "]}";
    }
    out << "],\"names\":{";
    bool first=true;
    for(const auto& [name,id]:names) {if(!first) out << ',';first=false;quote(out,name);out << ':' << id;}
    out << "},\"definitions\":{";first=true;
    for(const auto& [name,text]:script.definition) {if(!first) out << ',';first=false;quote(out,name);out << ':';quote(out,text);}
    out << "},\"cover\":";quote(out,script.cover);
    out << ",\"labels\":[";first=true;
    for(const auto& name:document.coverLabels()) {if(!first) out << ',';first=false;quote(out,name);}
    out << "],\"assumptions\":[";first=true;
    for(const auto& name:script.assumption) {if(!first) out << ',';first=false;quote(out,name);}
    // Source comments are shown as provenance, never treated as a certificate.
    out << "],\"note\":";
    std::istringstream lines(source);std::string line,note;
    while(std::getline(lines,line)&&recursive_script::trim(line).rfind("#",0)==0) note+=line+'\n';
    quote(out,note);out << '}';return out.str();
  } catch(const std::exception& error) {
    std::ostringstream out;out << "{\"ok\":false,\"error\":";quote(out,error.what());out << '}';return out.str();
  }
}
}

#ifdef __EMSCRIPTEN__
#include <emscripten/bind.h>
EMSCRIPTEN_BINDINGS(construction_view) {
  emscripten::function("parseConstruction",&construction_view::parse);
}
#else
int main() {
  std::string source((std::istreambuf_iterator<char>(std::cin)),{});
  std::cout << construction_view::parse(source);
}
#endif
