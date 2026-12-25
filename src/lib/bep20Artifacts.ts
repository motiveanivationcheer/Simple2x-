// Audited BEP-20 Contracts compiled with solc 0.8.39+commit.ce47f2c8.Emscripten.clang (evmVersion: paris, optimizer: 200 runs)
export type Bep20TokenType = 'standard' | 'mintable' | 'burnable';

export const BEP20_SOLIDITY_SOURCE = "// SPDX-License-Identifier: MIT\npragma solidity ^0.8.20;\n\nabstract contract BaseBEP20 {\n    string private _name;\n    string private _symbol;\n    uint8 private _decimals;\n    uint256 private _totalSupply;\n    address private _owner;\n\n    mapping(address => uint256) private _balances;\n    mapping(address => mapping(address => uint256)) private _allowances;\n\n    event Transfer(address indexed from, address indexed to, uint256 value);\n    event Approval(address indexed owner, address indexed spender, uint256 value);\n    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);\n\n    modifier onlyOwner() {\n        require(msg.sender == _owner, \"Caller is not the owner\");\n        _;\n    }\n\n    constructor(\n        string memory name_,\n        string memory symbol_,\n        uint8 decimals_,\n        uint256 initialSupply_,\n        address initialOwner_\n    ) {\n        require(initialOwner_ != address(0), \"Invalid owner\");\n        require(decimals_ <= 18, \"Decimals > 18\");\n        _name = name_;\n        _symbol = symbol_;\n        _decimals = decimals_;\n        _owner = initialOwner_;\n        emit OwnershipTransferred(address(0), initialOwner_);\n        if (initialSupply_ > 0) {\n            _mint(initialOwner_, initialSupply_);\n        }\n    }\n\n    function name() public view returns (string memory) { return _name; }\n    function symbol() public view returns (string memory) { return _symbol; }\n    function decimals() public view returns (uint8) { return _decimals; }\n    function totalSupply() public view returns (uint256) { return _totalSupply; }\n    function owner() public view returns (address) { return _owner; }\n    function getOwner() external view returns (address) { return _owner; }\n    function balanceOf(address account) public view returns (uint256) { return _balances[account]; }\n    function allowance(address tokenOwner, address spender) public view returns (uint256) { return _allowances[tokenOwner][spender]; }\n\n    function transfer(address to, uint256 value) public returns (bool) {\n        _transfer(msg.sender, to, value);\n        return true;\n    }\n\n    function approve(address spender, uint256 value) public returns (bool) {\n        _approve(msg.sender, spender, value);\n        return true;\n    }\n\n    function transferFrom(address from, address to, uint256 value) public returns (bool) {\n        uint256 currentAllowance = _allowances[from][msg.sender];\n        require(currentAllowance >= value, \"Insufficient allowance\");\n        unchecked { _approve(from, msg.sender, currentAllowance - value); }\n        _transfer(from, to, value);\n        return true;\n    }\n\n    function transferOwnership(address newOwner) public onlyOwner {\n        require(newOwner != address(0), \"Zero address\");\n        emit OwnershipTransferred(_owner, newOwner);\n        _owner = newOwner;\n    }\n\n    function _transfer(address from, address to, uint256 value) internal {\n        require(from != address(0) && to != address(0), \"Zero address\");\n        uint256 fromBalance = _balances[from];\n        require(fromBalance >= value, \"Insufficient balance\");\n        unchecked { _balances[from] = fromBalance - value; }\n        _balances[to] += value;\n        emit Transfer(from, to, value);\n    }\n\n    function _approve(address tokenOwner, address spender, uint256 value) internal {\n        require(tokenOwner != address(0) && spender != address(0), \"Zero address\");\n        _allowances[tokenOwner][spender] = value;\n        emit Approval(tokenOwner, spender, value);\n    }\n\n    function _mint(address account, uint256 value) internal {\n        require(account != address(0), \"Zero address\");\n        _totalSupply += value;\n        _balances[account] += value;\n        emit Transfer(address(0), account, value);\n    }\n\n    function _burn(address account, uint256 value) internal {\n        require(account != address(0), \"Zero address\");\n        uint256 accountBalance = _balances[account];\n        require(accountBalance >= value, \"Insufficient balance\");\n        unchecked {\n            _balances[account] = accountBalance - value;\n            _totalSupply -= value;\n        }\n        emit Transfer(account, address(0), value);\n    }\n}\n\ncontract StandardBEP20 is BaseBEP20 {\n    constructor(string memory name_, string memory symbol_, uint8 decimals_, uint256 initialSupply_, address initialOwner_)\n        BaseBEP20(name_, symbol_, decimals_, initialSupply_, initialOwner_) {}\n}\n\ncontract MintableBEP20 is BaseBEP20 {\n    constructor(string memory name_, string memory symbol_, uint8 decimals_, uint256 initialSupply_, address initialOwner_)\n        BaseBEP20(name_, symbol_, decimals_, initialSupply_, initialOwner_) {}\n\n    function mint(address to, uint256 amount) public onlyOwner returns (bool) {\n        _mint(to, amount);\n        return true;\n    }\n}\n\ncontract BurnableBEP20 is BaseBEP20 {\n    constructor(string memory name_, string memory symbol_, uint8 decimals_, uint256 initialSupply_, address initialOwner_)\n        BaseBEP20(name_, symbol_, decimals_, initialSupply_, initialOwner_) {}\n\n    function burn(uint256 value) public returns (bool) {\n        _burn(msg.sender, value);\n        return true;\n    }\n\n    function burnFrom(address account, uint256 value) public returns (bool) {\n        uint256 currentAllowance = allowance(account, msg.sender);\n        require(currentAllowance >= value, \"Insufficient allowance\");\n        unchecked { _approve(account, msg.sender, currentAllowance - value); }\n        _burn(account, value);\n        return true;\n    }\n}\n";

export const BEP20_ARTIFACTS: Record<Bep20TokenType, { abi: readonly any[]; bytecode: `0x${string}` }> = {
  "standard": {
    "abi": [
      {
        "inputs": [
          {
            "internalType": "string",
            "name": "name_",
            "type": "string"
          },
          {
            "internalType": "string",
            "name": "symbol_",
            "type": "string"
          },
          {
            "internalType": "uint8",
            "name": "decimals_",
            "type": "uint8"
          },
          {
            "internalType": "uint256",
            "name": "initialSupply_",
            "type": "uint256"
          },
          {
            "internalType": "address",
            "name": "initialOwner_",
            "type": "address"
          }
        ],
        "stateMutability": "nonpayable",
        "type": "constructor"
      },
      {
        "anonymous": false,
        "inputs": [
          {
            "indexed": true,
            "internalType": "address",
            "name": "owner",
            "type": "address"
          },
          {
            "indexed": true,
            "internalType": "address",
            "name": "spender",
            "type": "address"
          },
          {
            "indexed": false,
            "internalType": "uint256",
            "name": "value",
            "type": "uint256"
          }
        ],
        "name": "Approval",
        "type": "event"
      },
      {
        "anonymous": false,
        "inputs": [
          {
            "indexed": true,
            "internalType": "address",
            "name": "previousOwner",
            "type": "address"
          },
          {
            "indexed": true,
            "internalType": "address",
            "name": "newOwner",
            "type": "address"
          }
        ],
        "name": "OwnershipTransferred",
        "type": "event"
      },
      {
        "anonymous": false,
        "inputs": [
          {
            "indexed": true,
            "internalType": "address",
            "name": "from",
            "type": "address"
          },
          {
            "indexed": true,
            "internalType": "address",
            "name": "to",
            "type": "address"
          },
          {
            "indexed": false,
            "internalType": "uint256",
            "name": "value",
            "type": "uint256"
          }
        ],
        "name": "Transfer",
        "type": "event"
      },
      {
        "inputs": [
          {
            "internalType": "address",
            "name": "tokenOwner",
            "type": "address"
          },
          {
            "internalType": "address",
            "name": "spender",
            "type": "address"
          }
        ],
        "name": "allowance",
        "outputs": [
          {
            "internalType": "uint256",
            "name": "",
            "type": "uint256"
          }
        ],
        "stateMutability": "view",
        "type": "function"
      },
      {
        "inputs": [
          {
            "internalType": "address",
            "name": "spender",
            "type": "address"
          },
          {
            "internalType": "uint256",
            "name": "value",
            "type": "uint256"
          }
        ],
        "name": "approve",
        "outputs": [
          {
            "internalType": "bool",
            "name": "",
            "type": "bool"
          }
        ],
        "stateMutability": "nonpayable",
        "type": "function"
      },
      {
        "inputs": [
          {
            "internalType": "address",
            "name": "account",
            "type": "address"
          }
        ],
        "name": "balanceOf",
        "outputs": [
          {
            "internalType": "uint256",
            "name": "",
            "type": "uint256"
          }
        ],
        "stateMutability": "view",
        "type": "function"
      },
      {
        "inputs": [],
        "name": "decimals",
        "outputs": [
          {
            "internalType": "uint8",
            "name": "",
            "type": "uint8"
          }
        ],
        "stateMutability": "view",
        "type": "function"
      },
      {
        "inputs": [],
        "name": "getOwner",
        "outputs": [
          {
            "internalType": "address",
            "name": "",
            "type": "address"
          }
        ],
        "stateMutability": "view",
        "type": "function"
      },
      {
        "inputs": [],
        "name": "name",
        "outputs": [
          {
            "internalType": "string",
            "name": "",
            "type": "string"
          }
        ],
        "stateMutability": "view",
        "type": "function"
      },
      {
        "inputs": [],
        "name": "owner",
        "outputs": [
          {
            "internalType": "address",
            "name": "",
            "type": "address"
          }
        ],
        "stateMutability": "view",
        "type": "function"
      },
      {
        "inputs": [],
        "name": "symbol",
        "outputs": [
          {
            "internalType": "string",
            "name": "",
            "type": "string"
          }
        ],
        "stateMutability": "view",
        "type": "function"
      },
      {
        "inputs": [],
        "name": "totalSupply",
        "outputs": [
          {
            "internalType": "uint256",
            "name": "",
            "type": "uint256"
          }
        ],
        "stateMutability": "view",
        "type": "function"
      },
      {
        "inputs": [
          {
            "internalType": "address",
            "name": "to",
            "type": "address"
          },
          {
            "internalType": "uint256",
            "name": "value",
            "type": "uint256"
          }
        ],
        "name": "transfer",
        "outputs": [
          {
            "internalType": "bool",
            "name": "",
            "type": "bool"
          }
        ],
        "stateMutability": "nonpayable",
        "type": "function"
      },
      {
        "inputs": [
          {
            "internalType": "address",
            "name": "from",
            "type": "address"
          },
          {
            "internalType": "address",
            "name": "to",
            "type": "address"
          },
          {
            "internalType": "uint256",
            "name": "value",
            "type": "uint256"
          }
        ],
        "name": "transferFrom",
        "outputs": [
          {
            "internalType": "bool",
            "name": "",
            "type": "bool"
          }
        ],
        "stateMutability": "nonpayable",
        "type": "function"
      },
      {
        "inputs": [
          {
            "internalType": "address",
            "name": "newOwner",
            "type": "address"
          }
        ],
        "name": "transferOwnership",
        "outputs": [],
        "stateMutability": "nonpayable",
        "type": "function"
      }
    ],
    "bytecode": "0x608060405234801561001057600080fd5b50604051610cd4380380610cd483398101604081905261002f916102db565b84848484846001600160a01b03811661007f5760405162461bcd60e51b815260206004820152600d60248201526c24b73b30b634b21037bbb732b960991b60448201526064015b60405180910390fd5b60128360ff1611156100c35760405162461bcd60e51b815260206004820152600d60248201526c088cac6d2dac2d8e6407c40627609b1b6044820152606401610076565b60006100cf868261041e565b5060016100dc858261041e565b506002805460ff191660ff8516179055600480546001600160a01b0319166001600160a01b0383169081179091556040516000907f8be0079c531659141344cd1fd0a4f28419497f9722a3daafe3b4186f6b6457e0908290a38115610145576101458183610154565b50505050505050505050610507565b6001600160a01b0382166101995760405162461bcd60e51b815260206004820152600c60248201526b5a65726f206164647265737360a01b6044820152606401610076565b80600360008282546101ab91906104e0565b90915550506001600160a01b038216600090815260056020526040812080548392906101d89084906104e0565b90915550506040518181526001600160a01b038316906000907fddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef9060200160405180910390a35050565b634e487b7160e01b600052604160045260246000fd5b600082601f83011261024957600080fd5b81516001600160401b0381111561026257610262610222565b604051601f8201601f19908116603f011681016001600160401b038111828210171561029057610290610222565b6040528181528382016020018510156102a857600080fd5b60005b828110156102c7576020818601810151838301820152016102ab565b506000918101602001919091529392505050565b600080600080600060a086880312156102f357600080fd5b85516001600160401b0381111561030957600080fd5b61031588828901610238565b602088015190965090506001600160401b0381111561033357600080fd5b61033f88828901610238565b945050604086015160ff8116811461035657600080fd5b6060870151608088015191945092506001600160a01b038116811461037a57600080fd5b809150509295509295909350565b600181811c9082168061039c57607f821691505b6020821081036103bc57634e487b7160e01b600052602260045260246000fd5b50919050565b601f821115610419578282111561041957806000526020600020601f840160051c60208510156103f0575060005b90810190601f840160051c0360005b81811015610415576000838201556001016103ff565b5050505b505050565b81516001600160401b0381111561043757610437610222565b61044b816104458454610388565b846103c2565b6020601f82116001811461047f57600083156104675750848201515b600019600385901b1c1916600184901b1784556104d9565b600084815260208120601f198516915b828110156104af578785015182556020948501946001909201910161048f565b50848210156104cd5786840151600019600387901b60f8161c191681555b505060018360011b0184555b5050505050565b8082018082111561050157634e487b7160e01b600052601160045260246000fd5b92915050565b6107be806105166000396000f3fe608060405234801561001057600080fd5b50600436106100b45760003560e01c8063893d20e811610071578063893d20e81461015d5780638da5cb5b1461015d57806395d89b4114610178578063a9059cbb14610180578063dd62ed3e14610193578063f2fde38b146101cc57600080fd5b806306fdde03146100b9578063095ea7b3146100d757806318160ddd146100fa57806323b872dd1461010c578063313ce5671461011f57806370a0823114610134575b600080fd5b6100c16101e1565b6040516100ce91906105e1565b60405180910390f35b6100ea6100e536600461064b565b610273565b60405190151581526020016100ce565b6003545b6040519081526020016100ce565b6100ea61011a366004610675565b61028a565b60025460405160ff90911681526020016100ce565b6100fe6101423660046106b2565b6001600160a01b031660009081526005602052604090205490565b6004546040516001600160a01b0390911681526020016100ce565b6100c161031f565b6100ea61018e36600461064b565b61032e565b6100fe6101a13660046106d4565b6001600160a01b03918216600090815260066020908152604080832093909416825291909152205490565b6101df6101da3660046106b2565b61033b565b005b6060600080546101f090610707565b80601f016020809104026020016040519081016040528092919081815260200182805461021c90610707565b80156102695780601f1061023e57610100808354040283529160200191610269565b820191906000526020600020905b81548152906001019060200180831161024c57829003601f168201915b5050505050905090565b6000610280338484610417565b5060015b92915050565b6001600160a01b0383166000908152600660209081526040808320338452909152812054828110156102fc5760405162461bcd60e51b8152602060048201526016602482015275496e73756666696369656e7420616c6c6f77616e636560501b60448201526064015b60405180910390fd5b6103098533858403610417565b6103148585856104b4565b506001949350505050565b6060600180546101f090610707565b60006102803384846104b4565b6004546001600160a01b031633146103955760405162461bcd60e51b815260206004820152601760248201527f43616c6c6572206973206e6f7420746865206f776e657200000000000000000060448201526064016102f3565b6001600160a01b0381166103bb5760405162461bcd60e51b81526004016102f390610741565b6004546040516001600160a01b038084169216907f8be0079c531659141344cd1fd0a4f28419497f9722a3daafe3b4186f6b6457e090600090a3600480546001600160a01b0319166001600160a01b0392909216919091179055565b6001600160a01b0383161580159061043757506001600160a01b03821615155b6104535760405162461bcd60e51b81526004016102f390610741565b6001600160a01b0383811660008181526006602090815260408083209487168084529482529182902085905590518481527f8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925910160405180910390a3505050565b6001600160a01b038316158015906104d457506001600160a01b03821615155b6104f05760405162461bcd60e51b81526004016102f390610741565b6001600160a01b038316600090815260056020526040902054818110156105505760405162461bcd60e51b8152602060048201526014602482015273496e73756666696369656e742062616c616e636560601b60448201526064016102f3565b6001600160a01b03808516600090815260056020526040808220858503905591851681529081208054849290610587908490610767565b92505081905550826001600160a01b0316846001600160a01b03167fddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef846040516105d391815260200190565b60405180910390a350505050565b602081526000825180602084015260005b8181101561060f57602081860181015160408684010152016105f2565b506000604082850101526040601f19601f83011684010191505092915050565b80356001600160a01b038116811461064657600080fd5b919050565b6000806040838503121561065e57600080fd5b6106678361062f565b946020939093013593505050565b60008060006060848603121561068a57600080fd5b6106938461062f565b92506106a16020850161062f565b929592945050506040919091013590565b6000602082840312156106c457600080fd5b6106cd8261062f565b9392505050565b600080604083850312156106e757600080fd5b6106f08361062f565b91506106fe6020840161062f565b90509250929050565b600181811c9082168061071b57607f821691505b60208210810361073b57634e487b7160e01b600052602260045260246000fd5b50919050565b6020808252600c908201526b5a65726f206164647265737360a01b604082015260600190565b8082018082111561028457634e487b7160e01b600052601160045260246000fdfea2646970667358221220cd13655efcbc4545f0cde906d4743b83c6663313af7741980f08e77d2aa8c07d64736f6c63430008270033"
  },
  "mintable": {
    "abi": [
      {
        "inputs": [
          {
            "internalType": "string",
            "name": "name_",
            "type": "string"
          },
          {
            "internalType": "string",
            "name": "symbol_",
            "type": "string"
          },
          {
            "internalType": "uint8",
            "name": "decimals_",
            "type": "uint8"
          },
          {
            "internalType": "uint256",
            "name": "initialSupply_",
            "type": "uint256"
          },
          {
            "internalType": "address",
            "name": "initialOwner_",
            "type": "address"
          }
        ],
        "stateMutability": "nonpayable",
        "type": "constructor"
      },
      {
        "anonymous": false,
        "inputs": [
          {
            "indexed": true,
            "internalType": "address",
            "name": "owner",
            "type": "address"
          },
          {
            "indexed": true,
            "internalType": "address",
            "name": "spender",
            "type": "address"
          },
          {
            "indexed": false,
            "internalType": "uint256",
            "name": "value",
            "type": "uint256"
          }
        ],
        "name": "Approval",
        "type": "event"
      },
      {
        "anonymous": false,
        "inputs": [
          {
            "indexed": true,
            "internalType": "address",
            "name": "previousOwner",
            "type": "address"
          },
          {
            "indexed": true,
            "internalType": "address",
            "name": "newOwner",
            "type": "address"
          }
        ],
        "name": "OwnershipTransferred",
        "type": "event"
      },
      {
        "anonymous": false,
        "inputs": [
          {
            "indexed": true,
            "internalType": "address",
            "name": "from",
            "type": "address"
          },
          {
            "indexed": true,
            "internalType": "address",
            "name": "to",
            "type": "address"
          },
          {
            "indexed": false,
            "internalType": "uint256",
            "name": "value",
            "type": "uint256"
          }
        ],
        "name": "Transfer",
        "type": "event"
      },
      {
        "inputs": [
          {
            "internalType": "address",
            "name": "tokenOwner",
            "type": "address"
          },
          {
            "internalType": "address",
            "name": "spender",
            "type": "address"
          }
        ],
        "name": "allowance",
        "outputs": [
          {
            "internalType": "uint256",
            "name": "",
            "type": "uint256"
          }
        ],
        "stateMutability": "view",
        "type": "function"
      },
      {
        "inputs": [
          {
            "internalType": "address",
            "name": "spender",
            "type": "address"
          },
          {
            "internalType": "uint256",
            "name": "value",
            "type": "uint256"
          }
        ],
        "name": "approve",
        "outputs": [
          {
            "internalType": "bool",
            "name": "",
            "type": "bool"
          }
        ],
        "stateMutability": "nonpayable",
        "type": "function"
      },
      {
        "inputs": [
          {
            "internalType": "address",
            "name": "account",
            "type": "address"
          }
        ],
        "name": "balanceOf",
        "outputs": [
          {
            "internalType": "uint256",
            "name": "",
            "type": "uint256"
          }
        ],
        "stateMutability": "view",
        "type": "function"
      },
      {
        "inputs": [],
        "name": "decimals",
        "outputs": [
          {
            "internalType": "uint8",
            "name": "",
            "type": "uint8"
          }
        ],
        "stateMutability": "view",
        "type": "function"
      },
      {
        "inputs": [],
        "name": "getOwner",
        "outputs": [
          {
            "internalType": "address",
            "name": "",
            "type": "address"
          }
        ],
        "stateMutability": "view",
        "type": "function"
      },
      {
        "inputs": [
          {
            "internalType": "address",
            "name": "to",
            "type": "address"
          },
          {
            "internalType": "uint256",
            "name": "amount",
            "type": "uint256"
          }
        ],
        "name": "mint",
        "outputs": [
          {
            "internalType": "bool",
            "name": "",
            "type": "bool"
          }
        ],
        "stateMutability": "nonpayable",
        "type": "function"
      },
      {
        "inputs": [],
        "name": "name",
        "outputs": [
          {
            "internalType": "string",
            "name": "",
            "type": "string"
          }
        ],
        "stateMutability": "view",
        "type": "function"
      },
      {
        "inputs": [],
        "name": "owner",
        "outputs": [
          {
            "internalType": "address",
            "name": "",
            "type": "address"
          }
        ],
        "stateMutability": "view",
        "type": "function"
      },
      {
        "inputs": [],
        "name": "symbol",
        "outputs": [
          {
            "internalType": "string",
            "name": "",
            "type": "string"
          }
        ],
        "stateMutability": "view",
        "type": "function"
      },
      {
        "inputs": [],
        "name": "totalSupply",
        "outputs": [
          {
            "internalType": "uint256",
            "name": "",
            "type": "uint256"
          }
        ],
        "stateMutability": "view",
        "type": "function"
      },
      {
        "inputs": [
          {
            "internalType": "address",
            "name": "to",
            "type": "address"
          },
          {
            "internalType": "uint256",
            "name": "value",
            "type": "uint256"
          }
        ],
        "name": "transfer",
        "outputs": [
          {
            "internalType": "bool",
            "name": "",
            "type": "bool"
          }
        ],
        "stateMutability": "nonpayable",
        "type": "function"
      },
      {
        "inputs": [
          {
            "internalType": "address",
            "name": "from",
            "type": "address"
          },
          {
            "internalType": "address",
            "name": "to",
            "type": "address"
          },
          {
            "internalType": "uint256",
            "name": "value",
            "type": "uint256"
          }
        ],
        "name": "transferFrom",
        "outputs": [
          {
            "internalType": "bool",
            "name": "",
            "type": "bool"
          }
        ],
        "stateMutability": "nonpayable",
        "type": "function"
      },
      {
        "inputs": [
          {
            "internalType": "address",
            "name": "newOwner",
            "type": "address"
          }
        ],
        "name": "transferOwnership",
        "outputs": [],
        "stateMutability": "nonpayable",
        "type": "function"
      }
    ],
    "bytecode": "0x608060405234801561001057600080fd5b50604051610e0c380380610e0c83398101604081905261002f916102db565b84848484846001600160a01b03811661007f5760405162461bcd60e51b815260206004820152600d60248201526c24b73b30b634b21037bbb732b960991b60448201526064015b60405180910390fd5b60128360ff1611156100c35760405162461bcd60e51b815260206004820152600d60248201526c088cac6d2dac2d8e6407c40627609b1b6044820152606401610076565b60006100cf868261041e565b5060016100dc858261041e565b506002805460ff191660ff8516179055600480546001600160a01b0319166001600160a01b0383169081179091556040516000907f8be0079c531659141344cd1fd0a4f28419497f9722a3daafe3b4186f6b6457e0908290a38115610145576101458183610154565b50505050505050505050610507565b6001600160a01b0382166101995760405162461bcd60e51b815260206004820152600c60248201526b5a65726f206164647265737360a01b6044820152606401610076565b80600360008282546101ab91906104e0565b90915550506001600160a01b038216600090815260056020526040812080548392906101d89084906104e0565b90915550506040518181526001600160a01b038316906000907fddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef9060200160405180910390a35050565b634e487b7160e01b600052604160045260246000fd5b600082601f83011261024957600080fd5b81516001600160401b0381111561026257610262610222565b604051601f8201601f19908116603f011681016001600160401b038111828210171561029057610290610222565b6040528181528382016020018510156102a857600080fd5b60005b828110156102c7576020818601810151838301820152016102ab565b506000918101602001919091529392505050565b600080600080600060a086880312156102f357600080fd5b85516001600160401b0381111561030957600080fd5b61031588828901610238565b602088015190965090506001600160401b0381111561033357600080fd5b61033f88828901610238565b945050604086015160ff8116811461035657600080fd5b6060870151608088015191945092506001600160a01b038116811461037a57600080fd5b809150509295509295909350565b600181811c9082168061039c57607f821691505b6020821081036103bc57634e487b7160e01b600052602260045260246000fd5b50919050565b601f821115610419578282111561041957806000526020600020601f840160051c60208510156103f0575060005b90810190601f840160051c0360005b81811015610415576000838201556001016103ff565b5050505b505050565b81516001600160401b0381111561043757610437610222565b61044b816104458454610388565b846103c2565b6020601f82116001811461047f57600083156104675750848201515b600019600385901b1c1916600184901b1784556104d9565b600084815260208120601f198516915b828110156104af578785015182556020948501946001909201910161048f565b50848210156104cd5786840151600019600387901b60f8161c191681555b505060018360011b0184555b5050505050565b8082018082111561050157634e487b7160e01b600052601160045260246000fd5b92915050565b6108f6806105166000396000f3fe608060405234801561001057600080fd5b50600436106100cf5760003560e01c806370a082311161008c57806395d89b411161006657806395d89b41146101a6578063a9059cbb146101ae578063dd62ed3e146101c1578063f2fde38b146101fa57600080fd5b806370a0823114610162578063893d20e81461018b5780638da5cb5b1461018b57600080fd5b806306fdde03146100d4578063095ea7b3146100f257806318160ddd1461011557806323b872dd14610127578063313ce5671461013a57806340c10f191461014f575b600080fd5b6100dc61020f565b6040516100e99190610719565b60405180910390f35b610105610100366004610783565b6102a1565b60405190151581526020016100e9565b6003545b6040519081526020016100e9565b6101056101353660046107ad565b6102b8565b60025460405160ff90911681526020016100e9565b61010561015d366004610783565b61034d565b6101196101703660046107ea565b6001600160a01b031660009081526005602052604090205490565b6004546040516001600160a01b0390911681526020016100e9565b6100dc6103ae565b6101056101bc366004610783565b6103bd565b6101196101cf36600461080c565b6001600160a01b03918216600090815260066020908152604080832093909416825291909152205490565b61020d6102083660046107ea565b6103ca565b005b60606000805461021e9061083f565b80601f016020809104026020016040519081016040528092919081815260200182805461024a9061083f565b80156102975780601f1061026c57610100808354040283529160200191610297565b820191906000526020600020905b81548152906001019060200180831161027a57829003601f168201915b5050505050905090565b60006102ae3384846104a0565b5060015b92915050565b6001600160a01b03831660009081526006602090815260408083203384529091528120548281101561032a5760405162461bcd60e51b8152602060048201526016602482015275496e73756666696369656e7420616c6c6f77616e636560501b60448201526064015b60405180910390fd5b61033785338584036104a0565b61034285858561053d565b506001949350505050565b6004546000906001600160a01b031633146103a45760405162461bcd60e51b815260206004820152601760248201527621b0b63632b91034b9903737ba103a34329037bbb732b960491b6044820152606401610321565b6102ae838361066a565b60606001805461021e9061083f565b60006102ae33848461053d565b6004546001600160a01b0316331461041e5760405162461bcd60e51b815260206004820152601760248201527621b0b63632b91034b9903737ba103a34329037bbb732b960491b6044820152606401610321565b6001600160a01b0381166104445760405162461bcd60e51b815260040161032190610879565b6004546040516001600160a01b038084169216907f8be0079c531659141344cd1fd0a4f28419497f9722a3daafe3b4186f6b6457e090600090a3600480546001600160a01b0319166001600160a01b0392909216919091179055565b6001600160a01b038316158015906104c057506001600160a01b03821615155b6104dc5760405162461bcd60e51b815260040161032190610879565b6001600160a01b0383811660008181526006602090815260408083209487168084529482529182902085905590518481527f8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925910160405180910390a3505050565b6001600160a01b0383161580159061055d57506001600160a01b03821615155b6105795760405162461bcd60e51b815260040161032190610879565b6001600160a01b038316600090815260056020526040902054818110156105d95760405162461bcd60e51b8152602060048201526014602482015273496e73756666696369656e742062616c616e636560601b6044820152606401610321565b6001600160a01b0380851660009081526005602052604080822085850390559185168152908120805484929061061090849061089f565b92505081905550826001600160a01b0316846001600160a01b03167fddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef8460405161065c91815260200190565b60405180910390a350505050565b6001600160a01b0382166106905760405162461bcd60e51b815260040161032190610879565b80600360008282546106a2919061089f565b90915550506001600160a01b038216600090815260056020526040812080548392906106cf90849061089f565b90915550506040518181526001600160a01b038316906000907fddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef9060200160405180910390a35050565b602081526000825180602084015260005b81811015610747576020818601810151604086840101520161072a565b506000604082850101526040601f19601f83011684010191505092915050565b80356001600160a01b038116811461077e57600080fd5b919050565b6000806040838503121561079657600080fd5b61079f83610767565b946020939093013593505050565b6000806000606084860312156107c257600080fd5b6107cb84610767565b92506107d960208501610767565b929592945050506040919091013590565b6000602082840312156107fc57600080fd5b61080582610767565b9392505050565b6000806040838503121561081f57600080fd5b61082883610767565b915061083660208401610767565b90509250929050565b600181811c9082168061085357607f821691505b60208210810361087357634e487b7160e01b600052602260045260246000fd5b50919050565b6020808252600c908201526b5a65726f206164647265737360a01b604082015260600190565b808201808211156102b257634e487b7160e01b600052601160045260246000fdfea2646970667358221220463b6a9671b421ed348992c5a754637aaa3a3fadd9726db6b3fdb50cbc7f6e2464736f6c63430008270033"
  },
  "burnable": {
    "abi": [
      {
        "inputs": [
          {
            "internalType": "string",
            "name": "name_",
            "type": "string"
          },
          {
            "internalType": "string",
            "name": "symbol_",
            "type": "string"
          },
          {
            "internalType": "uint8",
            "name": "decimals_",
            "type": "uint8"
          },
          {
            "internalType": "uint256",
            "name": "initialSupply_",
            "type": "uint256"
          },
          {
            "internalType": "address",
            "name": "initialOwner_",
            "type": "address"
          }
        ],
        "stateMutability": "nonpayable",
        "type": "constructor"
      },
      {
        "anonymous": false,
        "inputs": [
          {
            "indexed": true,
            "internalType": "address",
            "name": "owner",
            "type": "address"
          },
          {
            "indexed": true,
            "internalType": "address",
            "name": "spender",
            "type": "address"
          },
          {
            "indexed": false,
            "internalType": "uint256",
            "name": "value",
            "type": "uint256"
          }
        ],
        "name": "Approval",
        "type": "event"
      },
      {
        "anonymous": false,
        "inputs": [
          {
            "indexed": true,
            "internalType": "address",
            "name": "previousOwner",
            "type": "address"
          },
          {
            "indexed": true,
            "internalType": "address",
            "name": "newOwner",
            "type": "address"
          }
        ],
        "name": "OwnershipTransferred",
        "type": "event"
      },
      {
        "anonymous": false,
        "inputs": [
          {
            "indexed": true,
            "internalType": "address",
            "name": "from",
            "type": "address"
          },
          {
            "indexed": true,
            "internalType": "address",
            "name": "to",
            "type": "address"
          },
          {
            "indexed": false,
            "internalType": "uint256",
            "name": "value",
            "type": "uint256"
          }
        ],
        "name": "Transfer",
        "type": "event"
      },
      {
        "inputs": [
          {
            "internalType": "address",
            "name": "tokenOwner",
            "type": "address"
          },
          {
            "internalType": "address",
            "name": "spender",
            "type": "address"
          }
        ],
        "name": "allowance",
        "outputs": [
          {
            "internalType": "uint256",
            "name": "",
            "type": "uint256"
          }
        ],
        "stateMutability": "view",
        "type": "function"
      },
      {
        "inputs": [
          {
            "internalType": "address",
            "name": "spender",
            "type": "address"
          },
          {
            "internalType": "uint256",
            "name": "value",
            "type": "uint256"
          }
        ],
        "name": "approve",
        "outputs": [
          {
            "internalType": "bool",
            "name": "",
            "type": "bool"
          }
        ],
        "stateMutability": "nonpayable",
        "type": "function"
      },
      {
        "inputs": [
          {
            "internalType": "address",
            "name": "account",
            "type": "address"
          }
        ],
        "name": "balanceOf",
        "outputs": [
          {
            "internalType": "uint256",
            "name": "",
            "type": "uint256"
          }
        ],
        "stateMutability": "view",
        "type": "function"
      },
      {
        "inputs": [
          {
            "internalType": "uint256",
            "name": "value",
            "type": "uint256"
          }
        ],
        "name": "burn",
        "outputs": [
          {
            "internalType": "bool",
            "name": "",
            "type": "bool"
          }
        ],
        "stateMutability": "nonpayable",
        "type": "function"
      },
      {
        "inputs": [
          {
            "internalType": "address",
            "name": "account",
            "type": "address"
          },
          {
            "internalType": "uint256",
            "name": "value",
            "type": "uint256"
          }
        ],
        "name": "burnFrom",
        "outputs": [
          {
            "internalType": "bool",
            "name": "",
            "type": "bool"
          }
        ],
        "stateMutability": "nonpayable",
        "type": "function"
      },
      {
        "inputs": [],
        "name": "decimals",
        "outputs": [
          {
            "internalType": "uint8",
            "name": "",
            "type": "uint8"
          }
        ],
        "stateMutability": "view",
        "type": "function"
      },
      {
        "inputs": [],
        "name": "getOwner",
        "outputs": [
          {
            "internalType": "address",
            "name": "",
            "type": "address"
          }
        ],
        "stateMutability": "view",
        "type": "function"
      },
      {
        "inputs": [],
        "name": "name",
        "outputs": [
          {
            "internalType": "string",
            "name": "",
            "type": "string"
          }
        ],
        "stateMutability": "view",
        "type": "function"
      },
      {
        "inputs": [],
        "name": "owner",
        "outputs": [
          {
            "internalType": "address",
            "name": "",
            "type": "address"
          }
        ],
        "stateMutability": "view",
        "type": "function"
      },
      {
        "inputs": [],
        "name": "symbol",
        "outputs": [
          {
            "internalType": "string",
            "name": "",
            "type": "string"
          }
        ],
        "stateMutability": "view",
        "type": "function"
      },
      {
        "inputs": [],
        "name": "totalSupply",
        "outputs": [
          {
            "internalType": "uint256",
            "name": "",
            "type": "uint256"
          }
        ],
        "stateMutability": "view",
        "type": "function"
      },
      {
        "inputs": [
          {
            "internalType": "address",
            "name": "to",
            "type": "address"
          },
          {
            "internalType": "uint256",
            "name": "value",
            "type": "uint256"
          }
        ],
        "name": "transfer",
        "outputs": [
          {
            "internalType": "bool",
            "name": "",
            "type": "bool"
          }
        ],
        "stateMutability": "nonpayable",
        "type": "function"
      },
      {
        "inputs": [
          {
            "internalType": "address",
            "name": "from",
            "type": "address"
          },
          {
            "internalType": "address",
            "name": "to",
            "type": "address"
          },
          {
            "internalType": "uint256",
            "name": "value",
            "type": "uint256"
          }
        ],
        "name": "transferFrom",
        "outputs": [
          {
            "internalType": "bool",
            "name": "",
            "type": "bool"
          }
        ],
        "stateMutability": "nonpayable",
        "type": "function"
      },
      {
        "inputs": [
          {
            "internalType": "address",
            "name": "newOwner",
            "type": "address"
          }
        ],
        "name": "transferOwnership",
        "outputs": [],
        "stateMutability": "nonpayable",
        "type": "function"
      }
    ],
    "bytecode": "0x608060405234801561001057600080fd5b50604051610eca380380610eca83398101604081905261002f916102db565b84848484846001600160a01b03811661007f5760405162461bcd60e51b815260206004820152600d60248201526c24b73b30b634b21037bbb732b960991b60448201526064015b60405180910390fd5b60128360ff1611156100c35760405162461bcd60e51b815260206004820152600d60248201526c088cac6d2dac2d8e6407c40627609b1b6044820152606401610076565b60006100cf868261041e565b5060016100dc858261041e565b506002805460ff191660ff8516179055600480546001600160a01b0319166001600160a01b0383169081179091556040516000907f8be0079c531659141344cd1fd0a4f28419497f9722a3daafe3b4186f6b6457e0908290a38115610145576101458183610154565b50505050505050505050610507565b6001600160a01b0382166101995760405162461bcd60e51b815260206004820152600c60248201526b5a65726f206164647265737360a01b6044820152606401610076565b80600360008282546101ab91906104e0565b90915550506001600160a01b038216600090815260056020526040812080548392906101d89084906104e0565b90915550506040518181526001600160a01b038316906000907fddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef9060200160405180910390a35050565b634e487b7160e01b600052604160045260246000fd5b600082601f83011261024957600080fd5b81516001600160401b0381111561026257610262610222565b604051601f8201601f19908116603f011681016001600160401b038111828210171561029057610290610222565b6040528181528382016020018510156102a857600080fd5b60005b828110156102c7576020818601810151838301820152016102ab565b506000918101602001919091529392505050565b600080600080600060a086880312156102f357600080fd5b85516001600160401b0381111561030957600080fd5b61031588828901610238565b602088015190965090506001600160401b0381111561033357600080fd5b61033f88828901610238565b945050604086015160ff8116811461035657600080fd5b6060870151608088015191945092506001600160a01b038116811461037a57600080fd5b809150509295509295909350565b600181811c9082168061039c57607f821691505b6020821081036103bc57634e487b7160e01b600052602260045260246000fd5b50919050565b601f821115610419578282111561041957806000526020600020601f840160051c60208510156103f0575060005b90810190601f840160051c0360005b81811015610415576000838201556001016103ff565b5050505b505050565b81516001600160401b0381111561043757610437610222565b61044b816104458454610388565b846103c2565b6020601f82116001811461047f57600083156104675750848201515b600019600385901b1c1916600184901b1784556104d9565b600084815260208120601f198516915b828110156104af578785015182556020948501946001909201910161048f565b50848210156104cd5786840151600019600387901b60f8161c191681555b505060018360011b0184555b5050505050565b8082018082111561050157634e487b7160e01b600052601160045260246000fd5b92915050565b6109b4806105166000396000f3fe608060405234801561001057600080fd5b50600436106100ea5760003560e01c806379cc67901161008c57806395d89b411161006657806395d89b41146101d4578063a9059cbb146101dc578063dd62ed3e146101ef578063f2fde38b1461022857600080fd5b806379cc6790146101a6578063893d20e8146101b95780638da5cb5b146101b957600080fd5b806323b872dd116100c857806323b872dd14610142578063313ce5671461015557806342966c681461016a57806370a082311461017d57600080fd5b806306fdde03146100ef578063095ea7b31461010d57806318160ddd14610130575b600080fd5b6100f761023d565b60405161010491906107be565b60405180910390f35b61012061011b366004610828565b6102cf565b6040519015158152602001610104565b6003545b604051908152602001610104565b610120610150366004610852565b6102e6565b60025460405160ff9091168152602001610104565b61012061017836600461088f565b61037b565b61013461018b3660046108a8565b6001600160a01b031660009081526005602052604090205490565b6101206101b4366004610828565b61038f565b6004546040516001600160a01b039091168152602001610104565b6100f761041d565b6101206101ea366004610828565b61042c565b6101346101fd3660046108ca565b6001600160a01b03918216600090815260066020908152604080832093909416825291909152205490565b61023b6102363660046108a8565b610439565b005b60606000805461024c906108fd565b80601f0160208091040260200160405190810160405280929190818152602001828054610278906108fd565b80156102c55780601f1061029a576101008083540402835291602001916102c5565b820191906000526020600020905b8154815290600101906020018083116102a857829003601f168201915b5050505050905090565b60006102dc338484610515565b5060015b92915050565b6001600160a01b0383166000908152600660209081526040808320338452909152812054828110156103585760405162461bcd60e51b8152602060048201526016602482015275496e73756666696369656e7420616c6c6f77616e636560501b60448201526064015b60405180910390fd5b6103658533858403610515565b6103708585856105b3565b506001949350505050565b600061038733836106e0565b506001919050565b6001600160a01b0382166000908152600660209081526040808320338452909152812054828110156103fc5760405162461bcd60e51b8152602060048201526016602482015275496e73756666696369656e7420616c6c6f77616e636560501b604482015260640161034f565b6104098433858403610515565b61041384846106e0565b5060019392505050565b60606001805461024c906108fd565b60006102dc3384846105b3565b6004546001600160a01b031633146104935760405162461bcd60e51b815260206004820152601760248201527f43616c6c6572206973206e6f7420746865206f776e6572000000000000000000604482015260640161034f565b6001600160a01b0381166104b95760405162461bcd60e51b815260040161034f90610937565b6004546040516001600160a01b038084169216907f8be0079c531659141344cd1fd0a4f28419497f9722a3daafe3b4186f6b6457e090600090a3600480546001600160a01b0319166001600160a01b0392909216919091179055565b6001600160a01b0383161580159061053557506001600160a01b03821615155b6105515760405162461bcd60e51b815260040161034f90610937565b6001600160a01b0383811660008181526006602090815260408083209487168084529482529182902085905590518481527f8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b92591015b60405180910390a3505050565b6001600160a01b038316158015906105d357506001600160a01b03821615155b6105ef5760405162461bcd60e51b815260040161034f90610937565b6001600160a01b0383166000908152600560205260409020548181101561064f5760405162461bcd60e51b8152602060048201526014602482015273496e73756666696369656e742062616c616e636560601b604482015260640161034f565b6001600160a01b0380851660009081526005602052604080822085850390559185168152908120805484929061068690849061095d565b92505081905550826001600160a01b0316846001600160a01b03167fddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef846040516106d291815260200190565b60405180910390a350505050565b6001600160a01b0382166107065760405162461bcd60e51b815260040161034f90610937565b6001600160a01b038216600090815260056020526040902054818110156107665760405162461bcd60e51b8152602060048201526014602482015273496e73756666696369656e742062616c616e636560601b604482015260640161034f565b6001600160a01b03831660008181526005602090815260408083208686039055600380548790039055518581529192917fddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef91016105a6565b602081526000825180602084015260005b818110156107ec57602081860181015160408684010152016107cf565b506000604082850101526040601f19601f83011684010191505092915050565b80356001600160a01b038116811461082357600080fd5b919050565b6000806040838503121561083b57600080fd5b6108448361080c565b946020939093013593505050565b60008060006060848603121561086757600080fd5b6108708461080c565b925061087e6020850161080c565b929592945050506040919091013590565b6000602082840312156108a157600080fd5b5035919050565b6000602082840312156108ba57600080fd5b6108c38261080c565b9392505050565b600080604083850312156108dd57600080fd5b6108e68361080c565b91506108f46020840161080c565b90509250929050565b600181811c9082168061091157607f821691505b60208210810361093157634e487b7160e01b600052602260045260246000fd5b50919050565b6020808252600c908201526b5a65726f206164647265737360a01b604082015260600190565b808201808211156102e057634e487b7160e01b600052601160045260246000fdfea26469706673582212206f011f8abff821f77f9e4b10bab2880d76fc0582fca3114fab66d025f408795f64736f6c63430008270033"
  }
} as const;
