# Além da taxa de resolução: o que as trajetórias de agentes de codificação revelam no SWE-bench Verified

Página web interativa que compara quatro modelos rodando o mesmo agente (mini-SWE-agent 2.0.0) nas 500 instâncias do SWE-bench Verified, cruzando o resultado de cada execução com o que aconteceu durante ela. Trabalho final de Gabriel de Souza Mendes (MDCC/UFC) para a disciplina de Visualização de Dados, 2026.2.

## Ver o site

Publicado em: [https://gabrielsouzam.github.io/swe-bench-trajectories-vis/](https://gabrielsouzam.github.io/swe-bench-trajectories-vis/)

Para rodar localmente, na raiz do repositório:

    python3 -m http.server 8000

e abrir http://localhost:8000. Os dados já processados estão em `data/`; não é preciso rodar o pipeline para ver o site.

## Regenerar os dados

As trajetórias brutas têm cerca de 1,2 GB e não estão no repositório. Os comandos abaixo partem da raiz do repositório e gravam os arquivos intermediários em `pipeline/dados/` (ignorada pelo Git).

Requisitos: Python 3, AWS CLI (acesso anônimo ao S3, sem credenciais), curl e uv.

1. Baixar as trajetórias e os resultados por instância dos quatro modelos:

       bash pipeline/baixar_dados.sh pipeline/dados

2. Baixar o conjunto SWE-bench Verified do Hugging Face (princeton-nlp/SWE-bench_Verified, arquivo `data/test-00000-of-00001.parquet`):

       curl -L -o pipeline/dados/swe-bench-verified.parquet \
         https://huggingface.co/datasets/princeton-nlp/SWE-bench_Verified/resolve/main/data/test-00000-of-00001.parquet

3. Extrair execuções e comandos das trajetórias (gera `execucoes.csv` e `acoes.csv`; só biblioteca padrão):

       python3 pipeline/extrair_trajetorias.py pipeline/dados

4. Calcular os atributos das instâncias (gera `instancias.csv`):

       uv run --no-project --with pandas --with pyarrow python3 pipeline/atributos_instancias.py pipeline/dados

5. Gerar os JSON lidos pelo site em `data/`:

       uv run --no-project --with pandas --with pyarrow python3 pipeline/gerar_json.py pipeline/dados data

Os passos 4 e 5 usam um ambiente temporário do uv com pandas e pyarrow, sem instalar nada no sistema.

## Estrutura

    data/       JSON gerados pelo pipeline (não editar à mão)
    js/         código da página: estado compartilhado, cálculos derivados, visões e componentes
    styles/     CSS, com cores e medidas em tokens.css
    lib/        cópia local do D3 v7.9.0
    pipeline/   scripts Python e shell que baixam e processam os dados

## Tecnologias

- D3 v7, em cópia local em `lib/` (sem CDN).
- JavaScript em módulos ES, sem bundler e sem dependências de npm.
- Python com pandas (e pyarrow para ler o parquet) no pipeline de dados.
