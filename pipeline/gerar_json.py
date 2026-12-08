"""Gera os arquivos JSON que o site carrega.

Uso:
    python gerar_json.py dados/ ../site/data/

Lê de dados/ os arquivos execucoes.csv, acoes.csv (extrair_trajetorias.py) e
instancias.csv (atributos_instancias.py). Os arquivos gerados usam nomes e chaves em
inglês, como o código do site; os rótulos exibidos ao leitor ficam em português, em
meta.json.

    meta.json         modelos, categorias, etapas e faixas de dificuldade, na ordem dos
                      índices usados nos outros arquivos, com rótulos em português
    runs.json         uma entrada por execução, em colunas (listas paralelas)
    instances.json    uma entrada por instância, em colunas
    sequences.json    para cada execução, a sequência de categorias dos comandos e as
                      posições dos comandos com erro
    transitions.json  grafo de transições agregado por modelo e resultado
    step-limit.json   taxa de resolução sob um limite de k passos (e de k comandos)
    matrix.json       matriz instância × modelo, já ordenada
    commands/NN.json  texto (até 200 caracteres) e código de retorno de cada comando,
                      em blocos de 100 execuções; o site carrega um bloco só quando o
                      tooltip ou o detalhe da sequência precisa dele

Os três últimos podem ser recalculados no navegador a partir dos quatro primeiros
quando houver filtro; aqui servem para a visão inicial e para conferir o código JS.
"""
import json
import sys
from pathlib import Path

import pandas as pd # type: ignore

# categoria no CSV -> (id em inglês, rótulo em português, etapa)
CATEGORIES = {
    "localizacao": ("locate", "Localização", "exploration"),
    "leitura": ("read", "Leitura", "exploration"),
    "edicao_codigo": ("edit", "Edição do código", "modification"),
    "script_aux": ("helper_script", "Script auxiliar", "verification"),
    "execucao": ("execute", "Rodar código", "verification"),
    "teste": ("test", "Teste", "verification"),
    "revisao": ("review", "Revisão", "verification"),
    "submissao": ("submit", "Submissão", "submission"),
    "ambiente": ("environment", "Ambiente", "other"),
    "outro": ("other", "Outros", "other"),
}
STAGES = {"exploration": "Exploração", "modification": "Modificação", "verification": "Verificação",
          "submission": "Submissão", "other": "Ambiente e outros"}
MODEL_LABELS = {"claude-4-5-haiku-high": "Claude 4.5 Haiku", "claude-4-5-opus-high": "Claude 4.5 Opus",
                "deepseek-3-2-high": "DeepSeek V3.2", "gpt-5-mini": "GPT-5 mini"}
DIFFICULTIES = ["<15 min fix", "15 min - 1 hour", "1-4 hours", ">4 hours"]
DIFFICULTY_GROUPS = [("lt15m", "< 15 min"), ("15m-1h", "15 min a 1 h"), ("gte1h", "≥ 1 h")]
GROUP_FROM_CSV = {"<15 min": 0, "15 min - 1 h": 1, ">=1 h": 2}
START, END = "start", "end"   # nós virtuais do grafo
CHUNK = 100                   # execuções por arquivo em commands/

CAT_IDS = [v[0] for v in CATEGORIES.values()]


def model_id(modelo: str) -> str:
    return modelo.split("_")[-1]


def write(folder: Path, name: str, obj) -> None:
    path = folder / name
    path.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")))
    print(f"gravado {path} ({path.stat().st_size / 1024:.0f} KB)")


def columns(df: pd.DataFrame) -> dict:
    return {c: [v if isinstance(v, list) or not pd.isna(v) else None for v in df[c].tolist()]
            for c in df.columns}


def aggregate_transitions(seqs: pd.Series) -> dict:
    """Média de cada transição por execução e participação no total de transições do
    grupo, que não depende do comprimento das execuções."""
    counts, total = {}, 0
    for cats in seqs:
        path = [START] + cats + [END]
        for pair in zip(path[:-1], path[1:]):
            counts[pair] = counts.get(pair, 0) + 1
            total += 1
    n = len(seqs)
    return {"runs": n, "transitions": total,
            "edges": [{"from": a, "to": b, "count": c,
                       "meanPerRun": round(c / n, 4), "share": round(c / total, 5)}
                      for (a, b), c in sorted(counts.items(), key=lambda kv: -kv[1])]}


def main(base: Path, out: Path):
    out.mkdir(parents=True, exist_ok=True)
    runs = pd.read_csv(base / "execucoes.csv")
    actions = pd.read_csv(base / "acoes.csv")
    inst = pd.read_csv(base / "instancias.csv", keep_default_na=False, na_values=[""])

    unknown = set(actions["categoria"]) - set(CATEGORIES)
    if unknown:
        sys.exit(f"categorias não previstas em acoes.csv: {unknown}")

    models = sorted(runs["modelo"].unique(), key=model_id)
    instance_ids = inst["instancia"].tolist()
    model_index = {m: i for i, m in enumerate(models)}
    instance_index = {s: i for i, s in enumerate(instance_ids)}
    cat_index = {k: i for i, k in enumerate(CATEGORIES)}

    runs = runs.sort_values(["modelo", "instancia"]).reset_index(drop=True)

    write(out, "meta.json", {
        "models": [{"id": model_id(m), "label": MODEL_LABELS.get(model_id(m), model_id(m))} for m in models],
        "categories": [{"id": cid, "label": label, "stage": stage} for cid, label, stage in CATEGORIES.values()],
        "stages": [{"id": s, "label": label,
                    "categories": [cid for cid, _, st in CATEGORIES.values() if st == s]}
                   for s, label in STAGES.items()],
        "difficulties": DIFFICULTIES,
        "difficultyGroups": [{"id": gid, "label": label} for gid, label in DIFFICULTY_GROUPS],
        "virtualNodes": [START, END],
        "instanceCount": len(instance_ids),
    })

    write(out, "runs.json", columns(pd.DataFrame({
        "id": range(len(runs)),
        "model": runs["modelo"].map(model_index),
        "instance": runs["instancia"].map(instance_index),
        "resolved": runs["resolvido"],
        "steps": runs["passos"],
        "commands": runs["comandos"],
        "failedCommands": runs["comandos_erro"],
        "categoryCounts": runs[[f"n_{csv}" for csv in CATEGORIES]].values.tolist(),
        "patchFiles": runs["patch_arquivos"],
        "patchLines": runs["patch_linhas_add"] + runs["patch_linhas_rem"],
        "limitExceeded": (runs["exit_status"] != "Submitted").astype(int),
        "cost": runs["custo"].round(4),
    })))

    write(out, "instances.json", columns(pd.DataFrame({
        "id": range(len(inst)),
        "name": inst["instancia"],
        "repo": inst["repositorio"],
        "difficulty": inst["dificuldade_ordem"],
        "difficultyGroup": inst["dificuldade_grupo"].map(GROUP_FROM_CSV),
        "refFiles": inst["ref_arquivos"],
        "refHunks": inst["ref_trechos"],
        "refLines": inst["ref_linhas_alteradas"],
        "modelsResolved": inst["n_modelos_resolvem"],
    })))

    actions = actions.sort_values(["modelo", "instancia", "ordem"])
    actions["code"] = actions["categoria"].map(cat_index).astype(str)
    actions["failed"] = actions["returncode"].notna() & (actions["returncode"] != 0)
    by_run = actions.groupby(["modelo", "instancia"], sort=False)
    codes = by_run["code"].agg("".join)
    failed = by_run.apply(lambda g: [i for i, e in enumerate(g["failed"]) if e], include_groups=False)
    keys = list(zip(runs["modelo"], runs["instancia"]))
    write(out, "sequences.json", {
        "encoding": "cada caractere é o índice da categoria em meta.categories",
        "codes": [codes[k] for k in keys],
        "failed": [failed[k] for k in keys],
    })

    chunk_dir = out / "commands"
    chunk_dir.mkdir(exist_ok=True)
    text = by_run.apply(lambda g: [[c if isinstance(c, str) else "",
                                    None if pd.isna(r) else int(r)]
                                   for c, r in zip(g["comando"], g["returncode"])], include_groups=False)
    for start in range(0, len(keys), CHUNK):
        part = keys[start:start + CHUNK]
        path = chunk_dir / f"{start // CHUNK:02d}.json"
        path.write_text(json.dumps({"firstRun": start, "runs": [text[k] for k in part]},
                                   ensure_ascii=False, separators=(",", ":")))
    print(f"gravados {len(range(0, len(keys), CHUNK))} blocos em {chunk_dir}")

    runs["cats"] = [[CAT_IDS[int(ch)] for ch in codes[k]] for k in keys]
    groups = {}
    for m in models + [None]:
        sel = runs if m is None else runs[runs["modelo"] == m]
        groups["all" if m is None else model_id(m)] = {
            "resolved": aggregate_transitions(sel.loc[sel["resolvido"] == 1, "cats"]),
            "failed": aggregate_transitions(sel.loc[sel["resolvido"] == 0, "cats"]),
            "all": aggregate_transitions(sel["cats"]),
        }
    write(out, "transitions.json", {
        "definition": "aresta = comando seguido do próximo na mesma execução; 'start' e 'end' marcam o "
                      "primeiro e o último comando; meanPerRun = count / runs; share = count / transitions",
        "groups": groups})

    curves = {}
    for measure, col in [("steps", "passos"), ("commands", "comandos")]:
        kmax = int(runs[col].max())
        curves[measure] = {"kMax": kmax, "models": {}}
        for m in models:
            sel = runs[runs["modelo"] == m]
            solved = sel.loc[sel["resolvido"] == 1, col]
            cum = solved.value_counts().reindex(range(kmax + 1), fill_value=0).cumsum()
            rate = (cum / len(sel)).round(4).tolist()
            final = rate[-1]
            curves[measure]["models"][model_id(m)] = {
                "instances": len(sel), "rate": rate, "finalRate": final,
                "maxObserved": int(sel[col].max()),
                "k90": next(k for k, t in enumerate(rate) if t >= 0.9 * final),
                "k95": next(k for k, t in enumerate(rate) if t >= 0.95 * final)}
    write(out, "step-limit.json", {
        "definition": "rate[k] = fração das instâncias resolvidas por execuções com no máximo k passos "
                      "(ou comandos); supõe que execuções mais curtas que o limite não mudariam e que as "
                      "mais longas seriam interrompidas sem resolver; k90 e k95 = menor k que alcança "
                      "90% e 95% da taxa final",
        **curves})

    solved = runs.pivot(index="instancia", columns="modelo", values="resolvido").reindex(columns=models)
    steps = runs.pivot(index="instancia", columns="modelo", values="passos").reindex(columns=models)
    order = inst.sort_values(["n_modelos_resolvem", "dificuldade_ordem", "ref_linhas_alteradas", "instancia"],
                             ascending=[False, True, True, True])
    write(out, "matrix.json", {
        "models": [model_id(m) for m in models],
        "rows": [{"instance": instance_index[s], "resolved": [int(v) for v in solved.loc[s]],
                  "steps": [int(v) for v in steps.loc[s]]} for s in order["instancia"]],
    })


if __name__ == "__main__":
    main(Path(sys.argv[1] if len(sys.argv) > 1 else "dados"),
         Path(sys.argv[2] if len(sys.argv) > 2 else "../site/data"))
