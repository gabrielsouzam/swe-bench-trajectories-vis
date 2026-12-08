"""Atributos de cada instância do SWE-bench Verified, para cruzar com as execuções.

Uso:
    python atributos_instancias.py dados/

Espera em dados/:
    swe-bench-verified.parquet  conjunto do Hugging Face (princeton-nlp/SWE-bench_Verified)
    execucoes.csv               gerado pelo extrair_trajetorias.py

Gera dados/instancias.csv, uma linha por instância, com:
    dificuldade          tempo estimado de correção dado pelos anotadores da OpenAI
    dificuldade_ordem    0 a 3, na ordem das faixas, para ordenar e filtrar
    dificuldade_grupo    "<15 min", "15 min - 1 h" e ">=1 h" (junta as duas faixas maiores,
                         que somam só 45 instâncias, 3 delas acima de 4 horas)
    ref_*                tamanho do patch de referência (arquivos, trechos, linhas)
    n_modelos_resolvem   quantos dos modelos em execucoes.csv resolvem a instância
    modelos_resolvem     quais, separados por ";"

Requer pandas e pyarrow (pip install pandas pyarrow).
"""
import re
import sys
from pathlib import Path

import pandas as pd # type: ignore

FAIXAS = ["<15 min fix", "15 min - 1 hour", "1-4 hours", ">4 hours"]
GRUPOS = {"<15 min fix": "<15 min", "15 min - 1 hour": "15 min - 1 h",
          "1-4 hours": ">=1 h", ">4 hours": ">=1 h"}


def tamanho_patch(patch: str) -> dict:
    """Mesma contagem de linhas do extrair_trajetorias.py, mais o número de trechos (@@)."""
    linhas = (patch or "").splitlines()
    return {
        "ref_arquivos": len(re.findall(r"^diff --git a/", patch or "", re.M)),
        "ref_trechos": sum(1 for l in linhas if l.startswith("@@")),
        "ref_linhas_add": sum(1 for l in linhas if l.startswith("+") and not l.startswith("+++")),
        "ref_linhas_rem": sum(1 for l in linhas if l.startswith("-") and not l.startswith("---")),
    }


def nome_curto(modelo: str) -> str:
    return modelo.split("_")[-1].removesuffix("-high")


def main(base: Path):
    verified = pd.read_parquet(base / "swe-bench-verified.parquet")
    execucoes = pd.read_csv(base / "execucoes.csv")

    desconhecidas = set(verified["difficulty"]) - set(FAIXAS)
    if desconhecidas:
        sys.exit(f"faixas de dificuldade não previstas: {desconhecidas}")
    faltando = set(execucoes["instancia"]) - set(verified["instance_id"])
    if faltando:
        sys.exit(f"{len(faltando)} instâncias das execuções não estão no parquet, ex.: {sorted(faltando)[:3]}")

    inst = pd.DataFrame({
        "instancia": verified["instance_id"],
        "repositorio": verified["instance_id"].str.split("__").str[0],
        "dificuldade": verified["difficulty"],
        "dificuldade_ordem": verified["difficulty"].map(FAIXAS.index),
        "dificuldade_grupo": verified["difficulty"].map(GRUPOS),
    })
    inst = pd.concat([inst, pd.DataFrame(verified["patch"].map(tamanho_patch).tolist())], axis=1)
    inst["ref_linhas_alteradas"] = inst["ref_linhas_add"] + inst["ref_linhas_rem"]

    resolvidas = execucoes[execucoes["resolvido"] == 1]
    por_inst = resolvidas.groupby("instancia")["modelo"].agg(
        n_modelos_resolvem="count",
        modelos_resolvem=lambda s: ";".join(sorted(nome_curto(m) for m in s)))
    inst = inst.merge(por_inst, on="instancia", how="left")
    inst["n_modelos_resolvem"] = inst["n_modelos_resolvem"].fillna(0).astype(int)
    inst["modelos_resolvem"] = inst["modelos_resolvem"].fillna("")
    inst["n_modelos_avaliados"] = inst["instancia"].map(execucoes.groupby("instancia").size()).fillna(0).astype(int)

    inst = inst.sort_values("instancia")
    inst.to_csv(base / "instancias.csv", index=False)
    print(f"gravado {base / 'instancias.csv'} ({len(inst)} linhas)")


if __name__ == "__main__":
    main(Path(sys.argv[1] if len(sys.argv) > 1 else "dados"))
