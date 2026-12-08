"""Extrai atributos das trajetórias do mini-SWE-agent v2.0.0 no SWE-bench Verified.

Uso:
    python extrair_trajetorias.py dados/

Espera em dados/ uma pasta por modelo (criada pelo baixar_dados.sh), cada uma com:
    per_instance_details.json
    trajs/<instancia>/<instancia>.traj.json

Categoria "submissao": só os comandos do protocolo de submissão que o prompt do
mini-SWE-agent pede (gravar o patch com git diff > arquivo, conferir o patch.txt e o
echo COMPLETE_TASK_AND_SUBMIT_FINAL_OUTPUT). Categoria "revisao": git diff na tela e
git status, ou seja, o agente olhando as próprias mudanças. Se o agente gravou o patch e
depois voltou a editar o código, aquele patch não foi o final e conta como revisão.

Gera em dados/:
    execucoes.csv  uma linha por (modelo, instância) com os sinais da trajetória
    acoes.csv      uma linha por comando, na ordem em que foi executado

Para inspecionar uma trajetória cujo formato não foi reconhecido:
    python extrair_trajetorias.py --diagnostico caminho/para/arquivo.traj.json
"""
import csv
import json
import re
import sys
from pathlib import Path

ORDEM_CATEGORIAS = ["submissao", "revisao", "ambiente", "teste", "edicao_codigo", "script_aux",
                    "execucao", "localizacao", "leitura", "outro"]

# só no início ou no fim do nome, para que linkcheck.py, checks.py e views/debug.py sigam sendo do repositório
NOME_AUX = re.compile(r"^(reproduce|repro|test|debug|check|verify)_|^(reproduce|repro)\.|^(tmp|scratch|demo|example)"
                      r"|_(test|debug|check)(\.\w+)?$", re.I)
BACKUP = re.compile(r"(\.(bak|backup|orig|old|save)|~)$", re.I)
ARQUIVOS_PATCH = re.compile(r"^diff --git a/(\S+)", re.M)
# redirecionamento de saída para arquivo: "> x.py", ">> x.py", "cat <<EOF > x.py" (ignora 2>&1 e /dev/null)
REDIRECT = re.compile(r"(?<![0-9&>])>{1,2}\s*['\"]?([^\s'\";&|()<>]+)")
TEE = re.compile(r"\btee\s+(?:-a\s+)?['\"]?([^\s'\";&|]+)")
SED_I = re.compile(r"\bsed\s+(?:-\w+\s+)*-i\S*\s+(?:(?:-e\s+)?(?:'[^']*'|\"[^\"]*\"|\S+)\s+)+?([^\s'\";&|]+\.\w+)")
PERL_I = re.compile(r"\bperl\s+[^|;&]*-\w*i\S*\s+[^|;&]*?([^\s'\";&|]+\.\w+)")
CAMINHO_QUOTADO = re.compile(r"['\"]((?:/testbed/)?[\w./-]+/[\w.-]+\.(?:py|pyx|pyi|txt|rst|cfg|toml|json|js|c|h|ini|yaml|yml))['\"]")
GIT_DIFF = re.compile(r"\bgit\s+(?:--no-pager\s+|-c\s+\S+\s+)*diff\b")
GIT_STATUS = re.compile(r"\bgit\s+(?:--no-pager\s+)*status\b")
ARQUIVO_PATCH = re.compile(r"(?:^|[\s/'\"])patch\.txt\b")   # nome que o prompt do agente manda usar
LE_ARQUIVO = re.compile(r"\b(cat|sed|head|tail|nl|less|wc|grep|ls|stat|file)\b")
SUBMISSAO_FINAL = re.compile(r"COMPLETE_TASK_AND_SUBMIT")
ESCRITA_PY = re.compile(r"\.write\(|write_text\(|open\([^)]*['\"][wa]\+?['\"]|fileinput|shutil\.(copy|move)")
CP_MV = re.compile(r"(?:^|[;&|\n(])\s*(?:cp|mv)\s+([^;&|\n)]+)")


def relativo_ao_repositorio(caminho: str) -> str:
    return caminho.removeprefix("/testbed/").removeprefix("./")


def arquivo_do_repositorio(caminho: str, do_patch: frozenset = frozenset()) -> bool:
    """Arquivo do patch submetido pela execução, qualquer que seja o nome; senão, arquivo
    dentro de /testbed, fora da raiz e sem nome de script auxiliar."""
    rel = relativo_ao_repositorio(caminho)
    if rel in do_patch:
        return True
    if not caminho.startswith("/testbed/") and caminho.startswith("/"):
        return False
    if "/" not in rel:          # arquivo solto na raiz do repositório
        return False
    if "/tests/" in caminho and Path(rel).name.startswith("test_"):
        return True             # edição em teste existente do projeto conta como código
    return not NOME_AUX.search(Path(rel).name)


def alvos_de_escrita(c: str) -> list:
    alvos = TEE.findall(c)
    alvos += [a for a in REDIRECT.findall(c) if a != "/dev/null" and not a.startswith("&")]
    if ESCRITA_PY.search(c):
        alvos += CAMINHO_QUOTADO.findall(c)
    return alvos


def destinos_de_copia(c: str) -> list:
    """Destino de cada cp/mv: o argumento depois de -t ou o último operando. O agente
    costuma escrever a versão nova em /tmp e copiá-la por cima do arquivo do repositório.
    Cópia de segurança (x.py -> x.py.bak) não é edição; a restauração (x.py.bak -> x.py) é."""
    destinos = []
    for args in CP_MV.findall(c):
        partes = [p.strip("'\"") for p in args.split() if ">" not in p]
        if "-t" in partes[:-1]:
            destinos.append(partes[partes.index("-t") + 1])
            continue
        operandos = [p for p in partes if not p.startswith("-")]
        if len(operandos) >= 2:
            destinos.append(operandos[-1])
    return [d for d in destinos if not BACKUP.search(d)]


def edicao_no_lugar(c: str, do_patch: frozenset = frozenset()) -> bool:
    """sed -i / perl -i só funcionam em arquivo que já existe; fora de /tmp e sem nome
    de script auxiliar, o arquivo é tratado como parte do repositório."""
    for a in SED_I.findall(c) + PERL_I.findall(c):
        if relativo_ao_repositorio(a) in do_patch:
            return True
        if not a.startswith("/tmp") and not NOME_AUX.search(Path(a).name):
            return True
    return False


def classificar(cmd: str, do_patch: frozenset = frozenset()) -> str:
    c = cmd.strip()
    c = re.sub(r"^(cd\s+\S+\s*&&\s*)+", "", c)
    c = re.sub(r"^(\w+=\S*\s+)+", "", c)   # PYTHONPATH=/testbed python ...
    if SUBMISSAO_FINAL.search(c):
        return "submissao"
    if re.search(r"\bgit\s+(apply(?![^|;&\n]*--(check|stat))|am|checkout\s+--|restore)\b|\bpatch\s+-p\d(?![^|;&\n]*--dry-run)", c):
        return "edicao_codigo"
    alvos = alvos_de_escrita(c)
    if edicao_no_lugar(c, do_patch) or any(arquivo_do_repositorio(a, do_patch) for a in alvos + destinos_de_copia(c)):
        return "edicao_codigo"   # editar o código vence qualquer outra coisa no mesmo comando
    if GIT_DIFF.search(c):
        return "submissao" if alvos else "revisao"   # gravar o patch x olhar o diff na tela
    if ARQUIVO_PATCH.search(c) and LE_ARQUIVO.search(c) and not alvos:
        return "submissao"                           # passo 2 do protocolo: conferir o patch.txt
    if re.search(r"pip\s+install|setup\.py|build_ext|conda\s+install|^which\b|python3?\s+--version", c):
        return "ambiente"
    if re.search(r"pytest|unittest|\btox\b|runtests|bin/test", c):
        return "teste"
    if re.search(r"site-packages", c):
        return "ambiente"
    if alvos or SED_I.search(c) or PERL_I.search(c):
        return "script_aux"
    if re.search(r"^\s*python3?\b", c):
        return "execucao"
    if GIT_STATUS.search(c) or re.search(r"\bgit\s+apply\b[^|;&\n]*--check|\bpatch\s+-p\d[^|;&\n]*--dry-run", c):
        return "revisao"
    if re.search(r"\b(grep|find|ls|rg|tree|git\s+(log|show|grep))\b", c):
        return "localizacao"
    if re.search(r"\b(cat|sed\s+-n|head|tail|nl|less|awk|wc)\b", c):
        return "leitura"
    return "outro"


def texto(conteudo) -> str:
    if conteudo is None:
        return ""
    if isinstance(conteudo, str):
        return conteudo
    if isinstance(conteudo, list):
        return " ".join(texto(p.get("text", p.get("output", ""))) if isinstance(p, dict) else str(p)
                        for p in conteudo)
    if isinstance(conteudo, dict):
        return texto(conteudo.get("text", conteudo.get("output", "")))
    return str(conteudo)


def comando_dos_argumentos(args) -> str:
    if isinstance(args, dict):
        return args.get("command", "")
    try:
        return json.loads(args).get("command", "")
    except (json.JSONDecodeError, TypeError, AttributeError):
        return ""


RE_RC = re.compile(r"<returncode>(-?\d+)</returncode>")
RE_BASH = re.compile(r"```(?:bash|sh)?\s*\n(.*?)```", re.S)


def eventos(msgs):
    """Normaliza as mensagens em ('passo',) , ('cmd', id, comando) e ('saida', id, texto).

    Cobre três formatos do mini-SWE-agent: tool_calls no estilo Chat Completions,
    itens function_call / function_call_output no estilo Responses da OpenAI,
    e comandos em bloco ```bash``` no texto do assistente."""
    for m in msgs:
        tipo, papel = m.get("type"), m.get("role")
        if m.get("object") == "response" or (papel is None and tipo is None and isinstance(m.get("output"), list)):
            yield ("passo",)
            for item in m.get("output") or []:
                if not isinstance(item, dict):
                    continue
                if item.get("type") == "function_call":
                    yield ("cmd", item.get("call_id") or item.get("id"), comando_dos_argumentos(item.get("arguments")))
                elif item.get("type") == "message":
                    for bloco in RE_BASH.findall(texto(item.get("content"))):
                        yield ("cmd", None, bloco)
        elif tipo == "function_call":
            yield ("cmd", m.get("call_id") or m.get("id"), comando_dos_argumentos(m.get("arguments")))
        elif tipo == "function_call_output":
            yield ("saida", m.get("call_id"), texto(m.get("output", m.get("content"))))
        elif papel == "tool":
            yield ("saida", m.get("tool_call_id"), texto(m.get("content")))
        elif papel == "assistant" or tipo == "message":
            yield ("passo",)
            chamadas = m.get("tool_calls") or []
            for tc in chamadas:
                fn = tc.get("function", tc)
                yield ("cmd", tc.get("id") or tc.get("call_id"), comando_dos_argumentos(fn.get("arguments")))
            if not chamadas:
                for item in m.get("content") if isinstance(m.get("content"), list) else []:
                    if isinstance(item, dict) and item.get("type") == "function_call":
                        yield ("cmd", item.get("call_id") or item.get("id"), comando_dos_argumentos(item.get("arguments")))
                for bloco in RE_BASH.findall(texto(m.get("content"))):
                    yield ("cmd", None, bloco)
        elif papel == "user" and RE_RC.search(texto(m.get("content"))):
            yield ("saida", None, texto(m.get("content")))


def ajustar_submissao(acoes: list) -> None:
    """Patch gravado ou conferido antes de uma nova edição do código não foi o patch
    final: passa de submissão para revisão. O echo COMPLETE_TASK... não muda."""
    ultima_edicao = max((i for i, a in enumerate(acoes) if a["categoria"] == "edicao_codigo"), default=-1)
    for a in acoes[:ultima_edicao]:
        if a["categoria"] == "submissao" and not a["final"]:
            a["categoria"] = "revisao"


def processar(traj_path: Path):
    d = json.loads(traj_path.read_text())
    msgs = d.get("messages") or d.get("trajectory") or []
    info = d.get("info", {})
    do_patch = frozenset(ARQUIVOS_PATCH.findall(info.get("submission") or ""))
    acoes, por_id, pendentes, passos_contados = [], {}, [], 0
    for ev in eventos(msgs):
        if ev[0] == "passo":
            passos_contados += 1
        elif ev[0] == "cmd":
            a = {"passo": max(passos_contados, 1), "categoria": classificar(ev[2], do_patch), "returncode": None,
                 "comando": " ".join(ev[2].split())[:200], "final": bool(SUBMISSAO_FINAL.search(ev[2]))}
            acoes.append(a)
            if ev[1]:
                por_id[ev[1]] = a
            else:
                pendentes.append(a)
        else:
            r = RE_RC.search(ev[2])
            alvo = por_id.get(ev[1]) if ev[1] else (pendentes.pop(0) if pendentes else None)
            if alvo is not None and r:
                alvo["returncode"] = int(r.group(1))
    ajustar_submissao(acoes)
    for a in acoes:
        del a["final"]
    passos = info.get("model_stats", {}).get("api_calls") or passos_contados
    return d.get("instance_id", traj_path.stem.split(".")[0]), info, passos, acoes


def estatisticas_patch(patch: str) -> dict:
    arquivos = ARQUIVOS_PATCH.findall(patch or "")
    add = sum(1 for l in (patch or "").splitlines() if l.startswith("+") and not l.startswith("+++"))
    rem = sum(1 for l in (patch or "").splitlines() if l.startswith("-") and not l.startswith("---"))
    return {"patch_arquivos": len(arquivos), "patch_linhas_add": add, "patch_linhas_rem": rem}


def diagnostico(traj_path: Path):
    d = json.loads(traj_path.read_text())
    print("chaves do arquivo:", list(d))
    msgs = d.get("messages") or d.get("trajectory") or []
    print("mensagens:", len(msgs))
    for m in msgs[:6]:
        resumo = {k: (type(v).__name__ if k != "role" and k != "type" else v) for k, v in m.items()}
        print(resumo)
    _, _, passos, acoes = processar(traj_path)
    print("passos:", passos, "comandos reconhecidos:", len(acoes))


def main(base: Path):
    linhas_exec, linhas_acao = [], []
    for pasta in sorted(p for p in base.iterdir() if p.is_dir()):
        detalhes_path = pasta / "per_instance_details.json"
        if not detalhes_path.exists():
            continue
        detalhes = json.loads(detalhes_path.read_text())
        modelo = pasta.name
        for traj in sorted((pasta / "trajs").glob("*/*.traj.json")):
            inst, info, passos, acoes = processar(traj)
            cont = {k: 0 for k in ORDEM_CATEGORIAS}
            for a in acoes:
                cont[a["categoria"]] += 1
            linhas_exec.append({
                "modelo": modelo,
                "instancia": inst,
                "repositorio": inst.split("__")[0],
                "resolvido": int(bool(detalhes.get(inst, {}).get("resolved", False))),
                "passos": passos,
                "comandos": len(acoes),
                "comandos_erro": sum(1 for a in acoes if a["returncode"] not in (0, None)),
                **{f"n_{k}": v for k, v in cont.items()},
                **estatisticas_patch(info.get("submission", "")),
                "exit_status": info.get("exit_status"),
                "custo": info.get("model_stats", {}).get("instance_cost"),
            })
            for i, a in enumerate(acoes):
                linhas_acao.append({"modelo": modelo, "instancia": inst, "ordem": i, **a})
        print(f"{modelo}: {sum(1 for l in linhas_exec if l['modelo'] == modelo)} trajetórias")

    for nome, linhas in [("execucoes.csv", linhas_exec), ("acoes.csv", linhas_acao)]:
        if not linhas:
            continue
        with open(base / nome, "w", newline="") as f:
            w = csv.DictWriter(f, fieldnames=list(linhas[0]))
            w.writeheader()
            w.writerows(linhas)
        print(f"gravado {base / nome} ({len(linhas)} linhas)")


if __name__ == "__main__":
    if len(sys.argv) > 2 and sys.argv[1] == "--diagnostico":
        diagnostico(Path(sys.argv[2]))
    else:
        main(Path(sys.argv[1] if len(sys.argv) > 1 else "dados"))
